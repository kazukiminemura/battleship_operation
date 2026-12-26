import { expect, it } from 'vitest'
import { batterySpec } from '../../src/game/data/coastal-battery'
import { createInitialState } from '../../src/game/data/masterdata'
import { stepCoastalBattery } from '../../src/game/simulation/coastal-battery'
import { stepProjectiles } from '../../src/game/simulation/projectiles'
import { createRngStreams } from '../../src/game/simulation/random'
import { TICKS_PER_SECOND } from '../../src/game/simulation/ticker'
import type { BuildingEntity, ProjectileEntity, ShipEntity } from '../../src/game/simulation/types'

function firingRange(stage: number) {
  const state = createInitialState('destroyer', stage)
  const player = state.entities.get('ship.player') as ShipEntity
  const guns = [...state.entities.values()].filter(
    (e): e is BuildingEntity => e.kind === 'building' && !!batterySpec(e.templateId),
  )
  state.entities.clear()
  player.pos = { x: 5000, y: 5000, z: 0 }
  player.vel = { x: 3, y: 0, z: 0 }
  state.entities.set(player.id, player)
  for (const gun of guns) {
    gun.pos = { x: 5000, y: 4000, z: 0 }
    state.entities.set(gun.id, gun)
  }
  state.extraction = { target: { x: 7400, y: 5000, z: 0 }, startedTick: 1 }
  state.tick = 3 * TICKS_PER_SECOND
  return { state, player, guns }
}

it('fires all three batteries during extraction and respects their individual reloads', () => {
  const { state, guns } = firingRange(60)
  expect(guns).toHaveLength(3)
  const fired = stepCoastalBattery(state)
  expect(fired.eventLog.map(e => e.sourceId)).toEqual(guns.map(g => g.id))
  expect(state.eventLog).toHaveLength(0)
  for (const gun of guns) {
    const spec = batterySpec(gun.templateId)
    if (!spec) throw new Error(gun.templateId)
    const interval = spec.interval * TICKS_PER_SECOND
    const shots = (delay: number) => stepCoastalBattery({ ...fired, eventLog: [], tick: state.tick + delay }).eventLog
      .filter(e => e.sourceId === gun.id)
    expect(shots(interval - 1)).toHaveLength(0)
    expect(shots(interval)).toHaveLength(1)
  }
})

it.each([1, 11, 21])('leads a moving ship but misses after a course change at stage %i', stage => {
  for (const evade of [false, true]) {
    const { state, player } = firingRange(stage)
    const rng = createRngStreams(123)
    let next = stepCoastalBattery(state)
    const shot = [...next.entities.values()].find((e): e is ProjectileEntity => e.kind === 'projectile')
    if (!shot) throw new Error('Battery did not fire')
    for (let i = 0; i < shot.initialLifetime; i++) {
      const x = player.pos.x + i * player.vel.x * (evade ? -1 : 1)
      const ship = next.entities.get(player.id) as ShipEntity
      next.entities.set(player.id, { ...ship, pos: { ...ship.pos, x } })
      next = stepProjectiles({ ...next, tick: state.tick + i }, rng.combat)
    }
    expect(next.metrics.playerDamageTaken > 0).toBe(!evade)
  }
})

it('starts charging on entering range and cancels the laser if the battery is destroyed', () => {
  const { state, player, guns } = firingRange(21)
  const gun = guns[0]
  if (!gun) throw new Error('Missing laser battery')
  player.pos.y = 9000
  expect(stepCoastalBattery(state)).toBe(state)
  player.pos.y = 5000
  const fired = stepCoastalBattery({ ...state, tick: state.tick + 1 })
  expect(fired.eventLog).toHaveLength(1)
  fired.entities.set(gun.id, { ...gun, hp: 0, destroyed: true })
  const cancelled = stepProjectiles(fired, createRngStreams(42).combat)
  expect([...cancelled.entities.values()].some(e => e.kind === 'projectile')).toBe(false)
})
