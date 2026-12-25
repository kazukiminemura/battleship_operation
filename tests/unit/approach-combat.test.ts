import { expect, it } from 'vitest'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { generateAiCommands, generateAutoPilotCommands } from '../../src/game/simulation/ai'
import { combatStep } from '../../src/game/simulation/combat'
import { stepDetection } from '../../src/game/simulation/detection'
import { deployEscorts } from '../../src/game/simulation/escorts'
import { FLAGSHIP_ID } from '../../src/game/simulation/mission'
import { generateAutoFireCommands } from '../../src/game/simulation/player-auto-commands'
import { createRngStreams } from '../../src/game/simulation/random'
import type { CombatState, ShipEntity } from '../../src/game/simulation/types'

function approach() {
  const state = createInitialState('destroyer', 20)
  const player = state.entities.get('ship.player') as ShipEntity
  const boss = state.entities.get(FLAGSHIP_ID) as ShipEntity
  const runway = [...state.entities.values()].find(e => e.kind === 'building' && e.templateId.includes('airfield'))!
  player.pos = { x: 1000, y: 5000, z: 0 }
  player.angle = 0
  boss.pos = { x: 10000, y: 5000, z: 0 }
  state.weather = 'clear'
  state.entryPath = [{ x: 2500, y: 5000 }, { x: 3500, y: 6500 }]
  state.mapObstacles = []
  state.entities.clear()
  for (const e of [player, boss, runway]) state.entities.set(e.id, e)
  return state
}
const player = (s: CombatState) => s.entities.get('ship.player') as ShipEntity

it('uses each buoy, then hands off to normal combat without modifying the original path', () => {
  const start = approach()
  const rng = createRngStreams(42)
  let state = start
  expect(generateAutoPilotCommands(state).map(c => c.type)).toEqual(['move'])
  let turned = false
  while (state.entryPath?.length && state.tick < 900) {
    state = combatStep(state, [], rng, STATIC_DATA)
    if (state.entryPath?.length === 1 && player(state).angle > .1) turned = true
  }
  expect(turned).toBe(true)
  expect(start.entryPath).toHaveLength(2)
  expect(state.engagementTick).toBe(state.tick)
  const { x, y } = player(state).pos
  expect(Math.hypot(x - 3500, y - 6500)).toBeLessThanOrEqual(400)
  expect(state.detectedByPlayer.has(FLAGSHIP_ID)).toBe(true)
  expect(generateAiCommands(state, rng.ai)).not.toHaveLength(0)
})

it('spots ships on departure without starting automatic fire', () => {
  const state = approach()
  const boss = state.entities.get(FLAGSHIP_ID) as ShipEntity
  boss.pos = { ...player(state).pos, x: 1500 }
  const seen = stepDetection(state)
  expect(seen.detectedByPlayer.has(FLAGSHIP_ID)).toBe(true)
  expect(generateAutoFireCommands(seen, true)).toHaveLength(0)
  expect(generateAutoFireCommands({ ...seen, entryPath: [] }, true).length).toBeGreaterThan(0)
})

it('allows detection, manual helm and fire while delaying aircraft until contact', () => {
  const rng = createRngStreams(123)
  const state = deployEscorts(approach(), ['guard'])
  state.tick = 89
  expect(stepDetection(state).enemyContacts.has(FLAGSHIP_ID)).toBe(true)
  expect(generateAiCommands(state, rng.ai)).toHaveLength(0)
  const next = combatStep(state, [
    { tick: 90, actorId: 'ship.player', type: 'move', value: 4 },
    { tick: 90, actorId: 'ship.player', type: 'fire.primary', target: { x: 1900, y: 5000, z: 0 } },
  ], rng, STATIC_DATA)
  expect(player(next).autoPilot).toBe(false)
  expect(player(next).speed).toBeGreaterThan(0)
  expect(next.metrics.playerAmmoSpent).toBeGreaterThan(0)
  expect(next.eventLog.some(e => e.type === 'entity.spawned')).toBe(false)
  expect(next.entities.get(FLAGSHIP_ID)).toEqual(state.entities.get(FLAGSHIP_ID))
  const boss = next.entities.get(FLAGSHIP_ID) as ShipEntity
  next.entities.set(boss.id, { ...boss, pos: { x: 5000, y: 5000, z: 0 } })
  const contact = combatStep(next, [], rng, STATIC_DATA)
  expect(contact.engagementTick).toBe(91)
  expect(contact.entryPath).toHaveLength(0)
  const launch = combatStep({ ...contact, tick: 180 }, [], rng, STATIC_DATA)
  expect(launch.eventLog.filter(e => e.type === 'entity.spawned')).toHaveLength(3)
})

it('never suppresses a sortie with an empty approach', () => {
  const state = approach()
  state.entryPath = []
  const next = combatStep({ ...state, tick: 89 }, [], createRngStreams(1), STATIC_DATA)
  expect(next.engagementTick).toBeUndefined()
  expect(next.eventLog.filter(e => e.type === 'entity.spawned')).toHaveLength(3)
})

it('starts escort duty at engagement, even when the approach lasts over 30 seconds', () => {
  const state = approach()
  state.stage = 5
  const rng = createRngStreams(4)
  const waiting = combatStep(state, [{ tick: 1, actorId: 'ship.player', type: 'stop' }], rng, STATIC_DATA)
  expect(waiting.entities.has('ship.transport')).toBe(false)
  const contact = combatStep({ ...waiting, tick: 950, entryPath: [{ x: 1000, y: 5000 }] }, [], rng, STATIC_DATA)
  expect(contact.operation?.ticks).toBe(0)
  expect(contact.missionResult).toBe('none')
  const active = combatStep(contact, [], rng, STATIC_DATA)
  expect(active.entities.has('ship.transport')).toBe(true)
  expect(active.operation?.ticks).toBe(1)
})
