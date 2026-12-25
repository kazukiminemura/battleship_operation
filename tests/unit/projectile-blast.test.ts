import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { stepProjectiles } from '../../src/game/simulation/projectiles'
import { createRngStreams } from '../../src/game/simulation/random'
import { initialRush, scoreSalvo } from '../../src/game/simulation/rush'
import type { CombatState, ProjectileEntity, ShipEntity } from '../../src/game/simulation/types'

const pos = (offset: number) => ({ x: 5000, y: 5000 + offset, z: 0 })
function scenario(damage: number, weaponType: ProjectileEntity['weaponType'] = 'gun') {
  const state = createInitialState()
  const player = state.entities.get('ship.player') as ShipEntity
  const enemy = { ...player, team: 'enemy' as const, armor: 0, hp: 500, maxHp: 500 }
  const shot: ProjectileEntity = {
    kind: 'projectile', id: 'round', pos: { ...pos(0), x: 4900 }, vel: { x: 200, y: 0, z: 0 },
    lifetime: 1, initialLifetime: 1, maxHeight: 100, ownerId: player.id, weaponType, damage, destroyed: false,
  }
  state.mapObstacles = []
  state.rush = { ...initialRush, charge: 0 }
  state.entities.clear()
  state.entities.set(player.id, { ...player, pos: pos(-20) })
  state.entities.set('direct', { ...enemy, id: 'direct', pos: pos(0) })
  state.entities.set('near', { ...enemy, id: 'near', pos: pos(45), armor: 100 })
  state.entities.set('edge', { ...enemy, id: 'edge', pos: pos(90) })
  state.entities.set(shot.id, shot)
  return state
}
function fire(state: CombatState) {
  return scoreSalvo(state, stepProjectiles(state, createRngStreams(1).combat))
}

it('uses the swept impact position and scales blast reach, falloff and armor separately from a direct hit', () => {
  const weak = fire(scenario(25))
  expect(weak.eventLog[0]?.blastRadius).toBe(45)
  expect(weak.entities.get('near')).toMatchObject({ hp: 500 })
  const state = scenario(100)
  const strong = fire(state)
  expect(strong.eventLog[0]).toMatchObject({ blastRadius: 90, position: pos(0) })
  expect(strong.entities.get('direct')).toMatchObject({ hp: 400 })
  expect(strong.entities.get('near')).toMatchObject({ hp: 493.75 })
  expect(strong.entities.get('edge')).toMatchObject({ hp: 500 })
  expect(strong.entities.get('ship.player')).toEqual(state.entities.get('ship.player'))
  expect(strong.metrics.hitCountByWeapon.gun).toBe(1)
  expect(strong.metrics.damageByWeapon.gun).toBe(106.25)
  expect(strong.rush?.charge).toBe(10)
  expect(strong.rush?.score).toBe(107)
  expect(fire(state)).toEqual(strong)
})

it('credits a near-miss kill once without a direct hit or charge', () => {
  const state = scenario(100)
  state.entities.delete('direct')
  const shot = state.entities.get('round') as ProjectileEntity
  shot.vel.x = 100
  const victim = state.entities.get('near') as ShipEntity
  victim.hp = 4
  const after = fire(state)
  expect(after.metrics.enemiesDestroyed).toBe(1)
  expect(after.metrics.damageByWeapon.gun).toBe(4)
  expect(after.metrics.hitCountByWeapon.gun).toBeUndefined()
  expect(after.rush).toMatchObject({ charge: 0, chain: 1 })
  expect(after.eventLog.filter(e => e.type === 'entity.destroyed')).toHaveLength(1)
})

it('excludes anti-aircraft fire and blocks underwater blasts across a pier', () => {
  expect(fire(scenario(100, 'aa')).entities.get('near')).toMatchObject({ hp: 500 })
  const state = scenario(100, 'torpedo')
  expect(fire(state).entities.get('near')).toMatchObject({ hp: 493.75 })
  state.mapObstacles = [{ id: 'pier', x: 5000, y: 5020, rx: 30, ry: 3 }]
  expect(fire(state).entities.get('near')).toMatchObject({ hp: 500 })
})
