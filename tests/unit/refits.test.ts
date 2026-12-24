import { describe, expect, it } from 'vitest'
import { applyRefits, refits } from '../../src/game/campaign/refits'
import { createInitialState } from '../../src/game/data/masterdata'
import { applyDamage } from '../../src/game/simulation/damage'
import { fleetObservers } from '../../src/game/simulation/detection'
import { createRngStreams } from '../../src/game/simulation/random'
import type { CombatState, ProjectileEntity, ShipEntity } from '../../src/game/simulation/types'
import { fireWeaponAtSlot, stepWeaponCooldowns } from '../../src/game/simulation/weapons'

const player = (s: CombatState) => s.entities.get('ship.player') as ShipEntity

describe('sortie refits', () => {
  it('provides five effective upgrades for each branch', () => {
    const ship = player(createInitialState('battleship'))
    ship.weapons = (['gun', 'secondary', 'aa', 'torpedo', 'missile'] as const)
      .map(type => ({ ...ship.weapons[0]!, type, damageRate: 1, reloadRate: 1 }))
    expect(refits).toHaveLength(20)
    for (const branch of ['frame', 'forward', 'aft', 'support']) {
      for (let i = 1; i <= 5; i++) {
        const id = branch + '-' + i
        expect(applyRefits(ship, [id]), id).not.toEqual(ship)
      }
    }
    const upgraded = applyRefits(ship, ['aft-4', 'support-5'])
    expect(upgraded.weapons.map(w => w.damageRate)).toEqual([1, 1, 1.25, 1.25, 1.25])
    expect(upgraded.weapons.map(w => w.reloadRate)).toEqual([1, 1, 1.2, 1.15, 1.15])
  })

  it('combines mobility, armor and night visibility with existing simulation rules', () => {
    const state = createInitialState('battleship')
    const ship = player(state)
    const armored = applyRefits(ship, ['frame-4', 'frame-4'])
    expect(armored.maxHp).toBe(Math.round(ship.maxHp * 1.16))
    expect(armored.hp - applyDamage(armored, 100).hp).toBeLessThan(ship.hp - applyDamage(ship, 100).hp)
    const scout = applyRefits(ship, ['frame-5', 'aft-5', 'forward-5'])
    expect(scout.maxSpeed).toBeCloseTo(ship.maxSpeed * 1.26)
    expect(scout.turnRate).toBeCloseTo(ship.turnRate * 1.35)
    state.entities.set(ship.id, scout)
    expect(fleetObservers({ ...state, weather: 'night' })[0]!.range).toBeCloseTo(ship.detectionRange * 1.45)
    expect(applyRefits(ship, ['unknown'])).toBe(ship)
  })

  it('stacks gunnery and ammunition with previous research in live fire', () => {
    const state = createInitialState('battleship')
    const ship = player(state)
    const fire = () => fireWeaponAtSlot(state, ship.id, 0, { x: 5000, y: 8400, z: 0 }, createRngStreams(5).combat)
    const shot = (s: CombatState) => [...s.entities.values()].find(e => e.kind === 'projectile') as ProjectileEntity
    const baseline = shot(fire())
    const gun = ship.weapons[0]!
    gun.damageRate = 1.4
    gun.reloadRate = 1.1
    const improved = applyRefits(ship, ['forward-4', 'support-4'])
    state.entities.set(ship.id, improved)
    const fired = fire()
    expect(shot(fired).damage).toBeCloseTo(baseline.damage * 1.56)
    const cooldown = (s: CombatState) => player(s).weapons[0]!.cooldownTick
    expect(cooldown(stepWeaponCooldowns(fired))).toBeCloseTo(cooldown(fired) - 1.36)
    expect(improved.weapons[0]!.maxAmmo).toBe(Math.round(gun.maxAmmo * 1.2))
    expect(gun.damageRate).toBe(1.4)
  })
})
