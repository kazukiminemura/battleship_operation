import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { fuelTank, warehouse } from '../../src/game/data/port'
import { stepProjectiles } from '../../src/game/simulation/projectiles'
import { createRngStreams } from '../../src/game/simulation/random'
import type { BuildingEntity, CombatState, ShipEntity } from '../../src/game/simulation/types'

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
  const opposite = facilities(end, fuelTank).slice(5)
  expect(opposite.every(t => t.hp > 0)).toBe(true)
  expect(opposite[0]!.hp).toBeLessThan(60)
  expect(opposite[4]!.hp).toBe(60)
  expect(facilities(end, warehouse).slice(0, 4).every(w => w.destroyed)).toBe(true)
  const pulses = end.eventLog.filter(e => e.type === 'tank.exploded')
  expect(pulses).toHaveLength(5)
  expect(pulses.every(e => e.blastRadius === 600)).toBe(true)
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

it('hits exposed hulls on both sides and counts damage and kills once', () => {
  const state = createInitialState('battleship')
  const tank = facilities(state, fuelTank)[0]!
  const player = state.entities.get('ship.player') as ShipEntity
  const near = { ...player, pos: { ...tank.pos, y: tank.pos.y + 750 }, angle: -Math.PI / 2 }
  state.entities.set(player.id, near)
  state.entities.set('enemy', { ...near, id: 'enemy', team: 'enemy', hp: 1,
    pos: { ...near.pos, x: near.pos.x + 150, y: tank.pos.y + 500 } })
  state.entities.set('far', { ...near, id: 'far', angle: 0 })
  const hit = shoot(state, tank)
  const end = advance(hit, 10)
  const loss = player.hp - (end.entities.get(player.id) as ShipEntity).hp
  expect(loss).toBeGreaterThan(0)
  expect(end.metrics.playerDamageTaken).toBe(loss)
  expect(end.entities.get('enemy')).toMatchObject({ destroyed: true })
  expect(end.metrics.enemiesDestroyed).toBe(1)
  expect(end.entities.get('far')).toMatchObject({ hp: player.hp })
  expect(near.hp).toBe(player.hp)
})
