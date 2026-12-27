import { describe, expect, it } from 'vitest'
import { HAYATE_ID, HAYATE_WEAPONS } from '../../src/game/data/hayate'
import { createDebugState, createInitialState, makeShipFromTemplate } from '../../src/game/data/masterdata'
import { worldUnitsPerMetre } from '../../src/game/data/ship-dimensions'
import { displayWeaponName } from '../../src/game/data/weapon-names'
import { withTurretGeometry } from '../../src/game/rendering/turret-geometry'
import { generateAutoFireCommands } from '../../src/game/simulation/player-auto-commands'
import { stepProjectiles } from '../../src/game/simulation/projectiles'
import { SeededRandom } from '../../src/game/simulation/random'
import { shipContactDimensions } from '../../src/game/simulation/ship-contact'
import { trainGuns } from '../../src/game/simulation/turret-traverse'
import type { CombatState, ShipEntity } from '../../src/game/simulation/types'
import { fireWeaponAtSlot, stepWeaponCooldowns } from '../../src/game/simulation/weapons'

const scale = worldUnitsPerMetre('destroyer')
const player = (state: CombatState) => state.entities.get('ship.player') as ShipEntity

function scenario(distance = 600) {
  const state = createInitialState('destroyer', 1, HAYATE_WEAPONS, HAYATE_ID)
  const boat = player(state)
  boat.pos = { x: 5000, y: 5000, z: 0 }
  boat.angle = 0
  const enemy = makeShipFromTemplate({
    id: 'target', templateId: 'hull.enemy.destroyer.basic', x: 5000 + distance, y: 5000, angle: 0, team: 'enemy',
  })
  state.entities.clear()
  state.entities.set(boat.id, boat)
  state.entities.set(enemy.id, enemy)
  state.detectedByPlayer.add(enemy.id)
  state.radarLocks = new Map([[enemy.id, state.tick]])
  return { state, boat, enemy }
}

describe('疾風 07 fixed armament', () => {
  it('trains both measured Blender gun mounts onto a broadside target before firing', () => {
    const { state, boat, enemy } = scenario()
    const target = { ...enemy.pos, x: boat.pos.x, y: boat.pos.y + 600 }
    let battle: CombatState = withTurretGeometry(state)
    expect(player(battle).traverse?.mounts.map(t => t.slot)).toEqual([0, 2])
    const orders = [0, 2].map(value => ({ type: 'fire.slot' as const, actorId: boat.id, tick: 0, value, target }))
    const rng = new SeededRandom(42)
    for (let tick = 0; tick < 50; tick++) {
      const trained = trainGuns({ ...battle, tick }, tick === 0 ? orders : [], [])
      battle = trained.state
      for (const command of trained.fire) {
        battle = fireWeaponAtSlot(battle, boat.id, command.value!, target, rng)
      }
    }
    const shots = battle.eventLog.filter(e => e.type === 'weapon.fired')
    expect(shots.map(e => e.weaponId).sort()).toEqual([boat.weapons[0]!.id, boat.weapons[2]!.id])
    expect(shots.every(e => e.position!.y > boat.pos.y)).toBe(true)
  })

  it.each([
    { slot: 0, distance: 600, count: 1, muzzle: 19.88, height: 5.17 },
    { slot: 1, distance: 1500, count: 8, muzzle: -11.53, height: 4.85 },
    { slot: 2, distance: -600, count: 1, muzzle: -24.56, height: 3.63 },
  ])('slot $slot fires from the modeled muzzle and damages a ship', ({ slot, distance, count, muzzle, height }) => {
    const { state, boat, enemy } = scenario(distance)
    const rng = new SeededRandom(73)
    const weapon = boat.weapons[slot]!
    expect(displayWeaponName(weapon.id)).toBe(weapon.name)
    expect(generateAutoFireCommands(state).some(c => c.value === slot)).toBe(true)
    let next = fireWeaponAtSlot(state, boat.id, slot, enemy.pos, rng)
    const fired = next.eventLog.at(-1)!
    expect(fired.salvoCount).toBe(count)
    expect((fired.position!.x - boat.pos.x) / scale).toBeCloseTo(muzzle, 1)
    expect(fired.position!.z / scale).toBeCloseTo(height, 1)
    expect(player(next).weapons[slot]!.ammo).toBe(weapon.ammo - count)
    expect(fireWeaponAtSlot(next, boat.id, slot, enemy.pos, rng)).toBe(next)
    for (let tick = 0; tick < 100; tick++) next = stepProjectiles(next, rng)
    expect((next.entities.get(enemy.id) as ShipEntity).hp).toBeLessThan(enemy.hp)
    expect(next.metrics.damageByWeapon[weapon.id]).toBeGreaterThan(0)
  })

  it('rotates both launcher banks with the hull while keeping their exits fixed when aiming', () => {
    const { state, boat, enemy } = scenario()
    boat.angle = Math.PI / 2
    const fired = fireWeaponAtSlot(state, boat.id, 1, enemy.pos, new SeededRandom(4))
    const points = fired.eventLog.at(-1)!.muzzlePositions!
    expect(points).toHaveLength(8)
    for (const [i, p] of points.entries()) {
      expect((boat.pos.x - p.x) / scale).toBeCloseTo([-2.18, -.96, .96, 2.18][Math.floor(i / 2)]!)
      expect((p.y - boat.pos.y) / scale).toBeCloseTo(i % 2 ? -11.81 : -11.53, 1)
      expect(p.z / scale).toBeCloseTo(i % 2 ? 5.99 : 4.85, 1)
    }
  })

  it('preserves the smaller contact envelope and all three slots with fast debug reloads', () => {
    const state = createDebugState('destroyer', HAYATE_ID)
    const boat = player(state)
    const size = shipContactDimensions(boat)
    expect(size.length / scale).toBeCloseTo(49)
    expect(size.beam / scale).toBeCloseTo(8.58)
    expect(boat.weapons.map(w => w.type)).toEqual(['gun', 'missile', 'secondary'])
    let next = fireWeaponAtSlot(state, boat.id, 1, { ...boat.pos, y: boat.pos.y - 600 }, new SeededRandom(8))
    expect(next.eventLog.at(-1)?.salvoCount).toBe(8)
    for (let tick = 0; tick < 20; tick++) next = stepWeaponCooldowns(next)
    expect(player(next).weapons[1]!.cooldownTick).toBe(0)
  })
})
