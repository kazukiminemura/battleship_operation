import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { HAYATE_HULL, HAYATE_ID, HAYATE_WEAPONS } from '../../src/game/data/hayate'
import { createInitialState } from '../../src/game/data/masterdata'
import { combatModelScale, MODEL_UNITS_PER_METRE } from '../../src/game/data/ship-dimensions'
import { createShipVisual } from '../../src/game/rendering/combat-ship-visual'
import { projectBow } from '../../src/game/rendering/bow-profile'
import { updateWeaponTraverse } from '../../src/game/rendering/ship-turret-traverse'
import { buildShip } from '../../src/game/rendering/three-ship-designer-renderer'
import { withTurretGeometry } from '../../src/game/rendering/turret-geometry'
import { SeededRandom } from '../../src/game/simulation/random'
import { trainGuns } from '../../src/game/simulation/turret-traverse'
import type { CombatState, ShipEntity } from '../../src/game/simulation/types'
import { fireWeaponAtSlot } from '../../src/game/simulation/weapons'

const player = (state: CombatState) => state.entities.get('ship.player') as ShipEntity
function sortie() {
  const state = createInitialState('destroyer', 1, HAYATE_WEAPONS, HAYATE_ID)
  const boat = player(state)
  boat.angle = 0
  state.entities.clear()
  state.entities.set(boat.id, boat)
  return withTurretGeometry(state)
}

describe('疾風 07 Blender model', () => {
  it('matches dock and combat dimensions and keeps both turret pivots clear of the fixed rack', () => {
    const dock = buildShip({ hull: HAYATE_HULL, armorBonus: 0, weapons: [], towerMount: { x: 0, y: 0 } })
    const boat = player(sortie())
    const visual = createShipVisual(boat, 1)
    expect(visual.model.name).toBe(dock.name)
    expect(visual.weaponMounts.map(m => m.userData.weaponId)).toEqual(boat.weapons.map(w => w.id))
    expect(boat.traverse!.mounts.map(t => t.slot)).toEqual([0, 2])
    const box = new THREE.Box3().setFromObject(dock.getObjectByName('blender-hull')!, true)
    expect((box.max.x - box.min.x) / MODEL_UNITS_PER_METRE).toBeCloseTo(49, 1)
    expect(dock.getObjectsByProperty('name', 'gun-barrel-1')).toHaveLength(2)
    for (const direction of [-1, 1]) {
      expect(projectBow(visual.model, direction)?.sides.every(side => side.length > 2)).toBe(true)
    }
  })

  it.each([0, 2])('slot %i traverses, then fires from the rotated Blender barrel', slot => {
    let state = sortie()
    const boat = player(state)
    const target = { x: boat.pos.x, y: boat.pos.y + 600, z: 0 }
    let fired = false
    for (let tick = 0; tick < 90; tick++) {
      const result = trainGuns({ ...state, tick }, [{ type: 'fire.slot', tick, actorId: boat.id, target, value: slot }], [])
      state = result.state
      if (result.fire.length) {
        state = fireWeaponAtSlot(state, boat.id, slot, target, new SeededRandom(7))
        fired = true
        break
      }
    }
    expect(fired).toBe(true)
    const visual = createShipVisual(player(state), 1)
    updateWeaponTraverse(visual.weaponMounts, player(state))
    visual.model.updateMatrixWorld(true)
    const barrel = visual.weaponMounts[slot]!.getObjectByName('gun-barrel-1')!
    const bounds = new THREE.Box3().setFromObject(barrel, true)
    const shot = state.eventLog.at(-1)!.position!
    expect(shot.y - boat.pos.y).toBeCloseTo(bounds.max.y, 1)
    expect(visual.weaponMounts[1]!.rotation.y).toBe(0)
  })

  it('matches all eight exit caps to actual projectile origins', () => {
    const state = sortie()
    const boat = player(state)
    const visual = createShipVisual(boat, 1)
    visual.model.updateMatrixWorld(true)
    const result = fireWeaponAtSlot(state, boat.id, 1, { ...boat.pos, x: boat.pos.x + 1200 }, new SeededRandom(8))
    const muzzles = result.eventLog.at(-1)!.muzzlePositions!
    expect(muzzles).toHaveLength(8)
    const vertices: THREE.Vector3[] = []
    visual.weaponMounts[1]!.traverse(o => {
      if (!(o instanceof THREE.Mesh)) return
      const p = o.geometry.getAttribute('position')
      for (let i = 0; i < p.count; i++) vertices.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld))
    })
    for (const p of muzzles) {
      const center = new THREE.Vector3(p.x - boat.pos.x, p.y - boat.pos.y, p.z)
      const rim = vertices.filter(v => v.distanceTo(center) < .34 * MODEL_UNITS_PER_METRE * combatModelScale(HAYATE_ID))
      expect(rim.length).toBeGreaterThanOrEqual(16)
      expect(new THREE.Box3().setFromPoints(rim).getCenter(new THREE.Vector3()).distanceTo(center)).toBeLessThan(.05)
    }
  })
})
