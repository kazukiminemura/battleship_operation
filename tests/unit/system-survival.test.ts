import { describe, expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { systemRatings } from '../../src/game/data/system-ratings'
import { applyDamage } from '../../src/game/simulation/damage'
import { initialControl, stepDamageControl } from '../../src/game/simulation/damage-control'
import { stepMovement } from '../../src/game/simulation/movement'
import { shipImpact } from '../../src/game/simulation/ship-impact'
import type { CombatState, ProjectileEntity, ShipEntity } from '../../src/game/simulation/types'

const player = (state: CombatState) => state.entities.get('ship.player') as ShipEntity

describe('survival equipment', () => {
  it('absorbs direct hits after armour, retaining penetration only for that impact', () => {
    const ship = { ...player(createInitialState()), armor: 100, barrier: 100 }
    const shot: ProjectileEntity = {
      kind: 'projectile', id: 'shot', ownerId: 'ship.enemy.destroyer.01', weaponType: 'missile',
      pos: ship.pos, vel: { x: 1, y: 0, z: 0 }, damage: 120,
      lifetime: 1, initialLifetime: 1, maxHeight: 0, destroyed: false,
    }
    const blocked = shipImpact(ship, shot, 24)
    expect(blocked).toMatchObject({ hp: ship.hp, barrier: 40 })
    expect(blocked.damageControl).toBeUndefined()
    expect(blocked.directHits).toBeUndefined()
    expect(ship.barrier).toBe(100)
    const hit = shipImpact(blocked, { ...shot, weaponType: 'torpedo', damage: 105 }, 24)
    expect(hit).toMatchObject({ armor: 100, hp: ship.hp - 20, barrier: 0 })
    expect(hit.damageControl?.flood).toBeGreaterThan(0)
    expect(applyDamage(hit, 10).hp).toBe(ship.hp - 25)
    expect(applyDamage(hit, -10).barrier).toBe(0)
  })

  it('speeds up each repair independently without changing engine repairs or the input state', () => {
    const state = createInitialState()
    const ship = player(state)
    const damageControl = { ...initialControl(), fire: 40, flood: 52, engine: 50 }
    const systems = systemRatings([{ partId: 'part.aux.damage-control.mkbeta' }, { partId: 'part.aux.flood-control.mk1' }])
    state.entities.set(ship.id, { ...ship, damageControl, systems })
    let next = state
    for (let i = 0; i < 10; i++) next = stepDamageControl(next, [])
    expect(player(next).damageControl).toMatchObject({ fire: 0, flood: 26, engine: 30 })
    for (let i = 0; i < 10; i++) next = stepDamageControl(next, [])
    expect(player(next).damageControl).toMatchObject({ fire: 0, flood: 0, engine: 10 })
    expect(player(state).damageControl).toMatchObject({ fire: 40, flood: 52, engine: 50 })
  })

  it.each([[1, 100], [4, 40]])('doubles acceleration without changing the speed cap or substep integration in stage %i', (stage, ticks) => {
    const state = createInitialState('destroyer', stage)
    const ship = player(state)
    const start = { ...ship, speed: 0, angle: 0, targetSpeed: ship.maxSpeed }
    state.entities.set(ship.id, start)
    const base = player(stepMovement(state))
    state.entities.set(ship.id, { ...start, systems: systemRatings([{ partId: 'part.aux.thruster' }]) })
    const accelerated = player(stepMovement(state))
    expect(accelerated.speed).toBeCloseTo(base.speed * 2)
    const split = player(stepMovement(stepMovement(state, .5), .5))
    expect(split.pos.x).toBeCloseTo(accelerated.pos.x)
    expect(split.speed).toBeCloseTo(accelerated.speed)
    expect(player(stepMovement(state, ticks)).speed).toBe(ship.maxSpeed)
  })
})
