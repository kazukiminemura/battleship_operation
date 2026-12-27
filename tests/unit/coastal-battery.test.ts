import { systemRatings } from '../../src/game/data/system-ratings'
import { assert, expect, it } from 'vitest'
import { batterySpec, stageBatteries } from '../../src/game/data/coastal-battery'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { combatStep } from '../../src/game/simulation/combat'
import { stepCoastalBattery } from '../../src/game/simulation/coastal-battery'
import { isOnLand } from '../../src/game/simulation/movement'
import { generateAutoFireCommands } from '../../src/game/simulation/player-auto-commands'
import { stepProjectiles } from '../../src/game/simulation/projectiles'
import { createRngStreams } from '../../src/game/simulation/random'
import type { BuildingEntity, CombatState, ShipEntity } from '../../src/game/simulation/types'

const batteries = (state: CombatState) => [...state.entities.values()].filter(
  (e): e is BuildingEntity => e.kind === 'building' && batterySpec(e.templateId) !== undefined,
)

it('places the entire coastal gun footprint on every campaign quay', () => {
  for (const { stage } of STATIC_DATA.stages) {
    const state = createInitialState('destroyer', stage)
    const guns = batteries(state)
    expect(guns).toHaveLength(stage <= 30 ? 1 : stage < 60 ? 2 : 3)
    for (const gun of guns) {
      const port = state.mapObstacles.filter(o => o.port)
      for (const x of [-gun.radius, gun.radius]) for (const y of [-gun.radius, gun.radius]) {
        expect(isOnLand(gun.pos.x + x, gun.pos.y + y, port)).toBe(true)
      }
    }
  }
})

it.each(['gun', 'laser', 'missile'])('increases the footprint and combat power of %s with rank', kind => {
  const specs = STATIC_DATA.stages.flatMap(s => stageBatteries(s.stage)).filter(s => s.kind === kind)
  const ranks = [...new Set(specs)]
  expect(ranks.map(s => s.tier)).toEqual([1, 2, 3])
  for (const [i, spec] of ranks.slice(1).entries()) {
    const previous = ranks[i]
    assert(previous)
    expect(spec.scale).toBeGreaterThan(previous.scale)
    expect(spec.hp).toBeGreaterThan(previous.hp)
    expect(spec.damage / spec.interval).toBeGreaterThan(previous.damage / previous.interval)
    expect(spec.range).toBeGreaterThan(previous.range)
  }
})

it('lets automatic AA engage incoming missiles even after the launcher is destroyed', () => {
  const state = createInitialState('destroyer', 11)
  const gun = batteries(state)[0]
  const player = state.entities.get('ship.player') as ShipEntity
  const aa = player.weapons.find(w => w.type === 'aa')
  assert(gun && aa)
  player.weapons = [{ ...aa, autoFire: true }]
  state.detectedByPlayer.clear()
  player.systems = systemRatings([{ partId: 'part.aux.radar' }])
  gun.destroyed = true
  state.entities.set('incoming', {
    kind: 'projectile', id: 'incoming', weaponType: 'missile', ownerId: gun.id,
    pos: { ...player.pos, y: player.pos.y - 250 }, vel: { x: 0, y: 10, z: 0 },
    damage: 35, lifetime: 25, initialLifetime: 25, maxHeight: 50, destroyed: false,
  })
  expect(generateAutoFireCommands(state)).toMatchObject([{ type: 'fire.slot', value: 0 }])
})

it.each([1, 20, 30, 31, 50])('gates airfield and carrier launch at stage %i', stage => {
  const state = createInitialState('destroyer', stage)
  const next = combatStep({ ...state, tick: 89 }, [], createRngStreams(42), STATIC_DATA)
  const planes = [...next.entities.values()].filter(e => e.kind === 'aircraft')
  expect(planes).toHaveLength(stage === 50 ? 3 : stage >= 31 ? 1 : 0)
})

function approachPort(distance: number) {
  const state = createInitialState()
  const gun = batteries(state)[0]!
  const player = state.entities.get('ship.player') as ShipEntity
  player.autoPilot = false
  player.weapons = []
  player.pos = { ...gun.pos, y: gun.pos.y + distance }
  for (const e of state.entities.values()) if (e.kind === 'ship' && e.team === 'enemy') state.entities.delete(e.id)
  return { state, gun, player }
}

it.each([false, true])('fires a real shell that can be dodged without damaging the quay (evade %s)', evade => {
  const { state, gun, player } = approachPort(1200)
  const rng = createRngStreams(123)
  let next = combatStep({ ...state, tick: 89 }, [], rng, STATIC_DATA)
  expect(next.eventLog).toContainEqual(expect.objectContaining({
    type: 'weapon.fired', sourceId: gun.id, targetPosition: player.pos,
  }))
  if (evade) next.entities.set(player.id, { ...player, pos: { ...player.pos, x: player.pos.x + 150 } })
  for (let i = 0; i < 60; i++) next = stepProjectiles({ ...next, tick: next.tick + 1 }, rng.combat)
  expect(next.entities.get(gun.id)).toMatchObject({ ...gun, nextShotTick: 270 })
  expect(next.metrics.playerDamageTaken > 0).toBe(!evade)
  expect([...next.entities.values()].some(e => e.kind === 'projectile' && !e.destroyed)).toBe(false)
})

it('respects range and stops firing when destroyed by a player shell', () => {
  const { state, gun, player } = approachPort(2401)
  state.tick = 90
  expect(stepCoastalBattery(state)).toBe(state)
  player.pos.y -= 1
  expect(stepCoastalBattery(state).eventLog).toHaveLength(1)
  state.entities.set('shell', {
    kind: 'projectile', id: 'shell', weaponType: 'gun', ownerId: player.id,
    pos: { ...gun.pos, y: gun.pos.y + 60 }, vel: { x: 0, y: -20, z: 0 },
    damage: gun.hp, lifetime: 1, initialLifetime: 1, maxHeight: 220, destroyed: false,
  })
  const after = stepProjectiles(state, createRngStreams(123).combat)
  expect(after.entities.get(gun.id)).toMatchObject({ destroyed: true, hp: 0 })
  expect(stepCoastalBattery(after)).toBe(after)
})
