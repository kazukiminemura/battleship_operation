import { Raycaster, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { combatModelScale } from '../../src/game/data/ship-dimensions'
import { createShipVisual } from '../../src/game/rendering/combat-ship-visual'
import { withTurretGeometry } from '../../src/game/rendering/turret-geometry'
import { FLAGSHIP_ID } from '../../src/game/simulation/mission'
import { SeededRandom } from '../../src/game/simulation/random'
import { bearing, safeYaw, turretPivot } from '../../src/game/simulation/turret-traverse'
import type { ShipEntity } from '../../src/game/simulation/types'
import { fireWeaponAtSlot, slotAim } from '../../src/game/simulation/weapons'

it.each([10, 20, 60])('keeps fired rounds clear of the stage %i flagship beyond the muzzles', stage => {
  const base = createInitialState('battleship', stage)
  const boss = base.entities.get(FLAGSHIP_ID) as ShipEntity
  const state = withTurretGeometry({ ...base, entities: new Map([[boss.id, { ...boss, angle: 0 }]]) })
  const ship = state.entities.get(boss.id) as ShipEntity
  const traverse = ship.traverse!
  const { model } = createShipVisual(ship, 1)
  model.rotation.set(0, 0, 0)
  model.scale.setScalar(1)
  model.updateMatrixWorld(true)
  const shell = model.getObjectByName(ship.superweapon!)!
  const scale = combatModelScale(ship.templateId, ship.superweaponScale)

  function check(slot: number, degrees: number, mustFire = false, distance = 2400) {
    const turret = traverse.mounts.find(t => t.slot === slot)!
    const pivot = turretPivot(ship, turret)
    const angle = degrees * Math.PI / 180
    const target = { x: pivot.x + distance * Math.cos(angle), y: pivot.y + distance * Math.sin(angle), z: 0 }
    const turn = bearing(ship, turret, target) - turret.yaw
    const goal = turret.yaw + Math.atan2(Math.sin(turn), Math.cos(turn))
    const yaw = safeYaw(turret, goal, traverse.mounts)
    const mounts = traverse.mounts.map(t => t === turret ? { ...t, yaw } : t)
    const aimed = { ...ship, traverse: { ...traverse, mounts } }
    const ready = { ...state, entities: new Map([[ship.id, aimed]]) }
    const result = fireWeaponAtSlot(ready, ship.id, slot, target, new SeededRandom(111444))
    const event = result.eventLog.find(e => e.type === 'weapon.fired' && e.sourceId === ship.id)
    const label = ship.superweapon + ' ' + ship.weapons[slot]!.name + ' ' + degrees + '°'
    if (!event && !mustFire) {
      expect(yaw !== goal || slotAim(aimed, slot, target).obstruction === '射線遮断', label).toBe(true)
      return
    }
    expect(event?.bores, label).toHaveLength(2)
    for (const bore of event!.bores!) {
      // Heading zero maps world X/Y to the hull's X/Z. Trace the actual launch
      // tangent from each muzzle past the far end of the ship, including pitch.
      const { origin, direction } = bore!
      const start = new Vector3(origin.x - ship.pos.x, origin.z - ship.pos.z, origin.y - ship.pos.y).divideScalar(scale)
      const axis = new Vector3(direction.x, direction.z, direction.y).normalize()
      // Include the tube itself so a davit cannot pierce the elevated barrel.
      const ray = new Raycaster(start.addScaledVector(axis, -turret.barrel!.length), axis)
      const hit = ray.intersectObject(shell, true)[0]
      expect.soft(hit?.object.name, label).toBeUndefined()
    }
  }

  // The centre turret can bear just off the bow, clear of the forward turret.
  check(0, 0, true)
  check(1, 10, true)
  check(2, 180, true)
  for (const slot of [0, 1, 2]) {
    check(slot, 90, true)
    check(slot, -90, true)
  }
  check(3, -90, true)
  check(4, 90, true)
  // These rays miss the bevels even though they intersect the enclosing boxes.
  check(3, -35, true)
  check(4, 35, true)
  if (stage === 20) check(2, 70, true, 5000)
  // No explicit mount coordinates on the older port/starboard secondaries.
  for (const [slot, sign] of [[3, 1], [4, -1]] as const) {
    const across = { x: ship.pos.x - 4700, y: ship.pos.y + sign * 1600, z: 0 }
    expect(slotAim(ship, slot, across).obstruction).toBe('射角外')
  }
  // The secondary guns clear their own sponsons but can hit the next deckhouse.
  const shallow = stage === 20 ? 8 : 15
  check(4, shallow)
  check(3, -shallow)
  check(1, 157)
})
