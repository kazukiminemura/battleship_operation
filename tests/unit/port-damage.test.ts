import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { fuelTank, warehouse } from '../../src/game/data/port'
import { stepProjectiles } from '../../src/game/simulation/projectiles'
import { createRngStreams } from '../../src/game/simulation/random'
import type { BuildingEntity, CombatState } from '../../src/game/simulation/types'

function facilities(state: CombatState, template: string) {
  return [...state.entities.values()].filter((b): b is BuildingEntity =>
    b.kind === 'building' && b.templateId === template)
}

function shoot(state: CombatState, ...targets: BuildingEntity[]) {
  const entities = new Map(state.entities)
  targets.forEach((b, i) => {
    const id = 'shot' + i
    entities.set(id, {
      kind: 'projectile', id, ownerId: 'ship.player', weaponType: 'gun',
      pos: { ...b.pos, y: b.pos.y + 20 }, vel: { x: 0, y: -20, z: 0 },
      damage: 140, lifetime: 1, initialLifetime: 1, maxHeight: 100, destroyed: false,
    })
  })
  return stepProjectiles({ ...state, entities }, createRngStreams(1).combat)
}

function advance(state: CombatState, ticks: number) {
  const rng = createRngStreams(1).combat
  for (let i = 0; i < ticks; i++) state = stepProjectiles({ ...state, tick: state.tick + 1 }, rng)
  return state
}

it('a direct warehouse hit leaves the rest of the port intact', () => {
  const state = createInitialState()
  const target = facilities(state, warehouse)[0]!
  const after = advance(shoot(state, target), 90)
  expect(after.entities.get(target.id)).toMatchObject({ hp: 0, destroyed: true })
  expect(after.eventLog.filter(e => e.type === 'entity.destroyed')).toHaveLength(1)
  expect(facilities(after, fuelTank)).toEqual(facilities(state, fuelTank))
  expect(target.destroyed).toBe(false)
})

it('propagates across one tank row at ten-tick intervals and damages nearby warehouses', () => {
  const state = createInitialState()
  const hit = shoot(state, facilities(state, fuelTank)[0]!)
  const count = (s: CombatState) => facilities(s, fuelTank).filter(b => b.destroyed).length
  expect(count(advance(hit, 9))).toBe(1)
  expect(count(advance(hit, 10))).toBe(2)
  const end = advance(hit, 80)
  expect(count(end)).toBe(5)
  expect(facilities(end, fuelTank).slice(5)).toEqual(facilities(state, fuelTank).slice(5))
  expect(facilities(end, warehouse)[0]?.destroyed).toBe(true)
  expect(facilities(end, warehouse)[3]?.hp).toBe(110)
  expect(end.eventLog.filter(e => e.type === 'weapon.hit')).toHaveLength(1)
  expect(end.eventLog).toEqual(advance(hit, 120).eventLog)
})

it('two converging blasts only destroy a target once', () => {
  const state = createInitialState()
  const tanks = facilities(state, fuelTank)
  const end = advance(shoot(state, tanks[0]!, tanks[2]!), 80)
  const destroyed = end.eventLog.filter(e => e.type === 'entity.destroyed').map(e => e.targetId)
  expect(destroyed).toContain(tanks[1]!.id)
  expect(new Set(destroyed).size).toBe(destroyed.length)
})
