import { expect, it } from 'vitest'
import { systemRatings } from '../../src/game/data/system-ratings'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { generateAiCommands, generateAutoPilotCommands } from '../../src/game/simulation/ai'
import { combatStep } from '../../src/game/simulation/combat'
import { initialControl } from '../../src/game/simulation/damage-control'
import { stepDetection } from '../../src/game/simulation/detection'
import { deployEscorts } from '../../src/game/simulation/escorts'
import { FLAGSHIP_ID } from '../../src/game/simulation/mission'
import { generateAutoFireCommands } from '../../src/game/simulation/player-auto-commands'
import { createRngStreams } from '../../src/game/simulation/random'
import type { CombatState, ShipEntity } from '../../src/game/simulation/types'

function approach() {
  const state = createInitialState('destroyer', 50)
  const player = state.entities.get('ship.player') as ShipEntity
  const boss = state.entities.get(FLAGSHIP_ID) as ShipEntity
  const runway = [...state.entities.values()].find(e => e.kind === 'building' && e.templateId.includes('airfield'))!
  player.pos = { x: 1000, y: 5000, z: 0 }
  player.angle = 0
  // Route-only scenarios keep automatic weapons on hold.
  for (const weapon of player.weapons) weapon.autoFire = false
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

it('holds fire on visual contact until the radar sweep reaches the ship', () => {
  const state = approach()
  const own = player(state)
  own.weapons[0]!.autoFire = true
  const boss = state.entities.get(FLAGSHIP_ID) as ShipEntity
  state.entities = new Map([[own.id, own], [boss.id, boss]])
  const visible = stepDetection(state)
  expect(visible.detectedByPlayer.has(boss.id)).toBe(true)
  expect(generateAutoFireCommands(visible)).toEqual([])
  expect(generateAutoFireCommands(visible, true)).toEqual([])
  own.systems = systemRatings([{ partId: 'part.aux.radar' }])
  const waiting = stepDetection({ ...state, tick: 60 })
  expect(generateAutoFireCommands(waiting)).toEqual([])
  const locked = stepDetection({ ...waiting, tick: 114 })
  expect(generateAutoFireCommands(locked)).toHaveLength(1)
  expect(generateAutoFireCommands(stepDetection({ ...locked, tick: 150 }))).toHaveLength(1)
  expect(generateAutoFireCommands(stepDetection({ ...locked, tick: 240 }))).toEqual([])
  boss.pos.x = own.pos.x + 200
  own.damageControl = { ...initialControl(), jam: 1 }
  const jammed = stepDetection(locked)
  expect(jammed.detectedByPlayer.has(boss.id)).toBe(true)
  expect(jammed.radarLocks.has(boss.id)).toBe(false)
  own.damageControl = initialControl()
  own.systems = systemRatings([])
  expect(generateAutoFireCommands(stepDetection(locked))).toEqual([])
})

it('opens automatic fire on radar contact during approach and ignores stale contacts', () => {
  const range = 10000
  const state = approach()
  const own = player(state)
  state.weather = 'night'
  own.detectionRange = 8000
  own.systems = systemRatings([{ partId: 'part.aux.radar' }])
  own.weapons[0]!.autoFire = true
  const boss = state.entities.get(FLAGSHIP_ID) as ShipEntity
  state.entities = new Map([[own.id, own], [boss.id, boss]])
  boss.pos = { ...own.pos, x: own.pos.x + range }
  const seen = stepDetection(state)
  expect(generateAutoFireCommands(seen)).toHaveLength(1)
  const next = combatStep(state, [], createRngStreams(42), STATIC_DATA)
  expect(next.metrics.playerAmmoSpent).toBeGreaterThan(0)
  expect(next.engagementTick).toBe(1)
  boss.pos.x++
  const lost = stepDetection(seen)
  expect(lost.enemyContacts.has(boss.id)).toBe(true)
  expect(generateAutoFireCommands(lost)).toHaveLength(0)
})

it('opens combat when an escort alone can fire on a shared contact', () => {
  const state = deployEscorts(approach(), ['guard'])
  player(state).systems = systemRatings([{ partId: 'part.aux.radar' }])
  const next = combatStep(state, [], createRngStreams(123), STATIC_DATA)
  expect(next.engagementTick).toBe(1)
  expect(next.eventLog.some(e => e.type === 'weapon.fired' && e.sourceId !== 'ship.player')).toBe(true)
})

it('allows detection, manual helm and fire while delaying aircraft until contact', () => {
  const rng = createRngStreams(123)
  const state = approach()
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
