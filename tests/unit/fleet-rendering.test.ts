import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { createDebugState } from '../../src/game/data/masterdata'
import { createShipVisual, rescaleShipVisual, shipDesignKey, shipDetail, useTacticalModel } from '../../src/game/rendering/combat-ship-visual'
import { shipInViewport } from '../../src/game/rendering/ship-projection'
import { batchRigidMeshes, disposeInstances } from '../../src/game/rendering/mount-parts'
import { shipContactDimensions } from '../../src/game/simulation/ship-contact'
import type { ShipEntity } from '../../src/game/simulation/types'

const state = createDebugState()
const player = state.entities.get('ship.player') as ShipEntity
const enemy = [...state.entities.values()].find((e): e is ShipEntity => e.kind === 'ship' && e.team === 'enemy')!

function triangles(model: THREE.Object3D) {
  let count = 0
  model.traverseVisible(node => {
    if (node instanceof THREE.Mesh) count += (node.geometry.index?.count ?? node.geometry.attributes.position.count) / 3
  })
  return count
}

describe('fleet rendering', () => {
  it('reuses the visual key on firing but invalidates it when a battery changes', () => {
    const visual = createShipVisual(enemy, 1, 'cached', true)
    const weapons = enemy.weapons.map(w => ({ ...w, ammo: w.ammo - 1 }))
    expect(shipDesignKey({ ...enemy, weapons }, visual)).toBe('cached')
    weapons[0]!.barrels = 7
    expect(shipDesignKey({ ...enemy, weapons }, visual)).toBe(shipDesignKey({ ...enemy, weapons }))
  })

  it('draws repeated barrels together while retaining their positions after traverse', () => {
    const mount = new THREE.Group()
    mount.scale.setScalar(.45)
    mount.rotation.y = .5
    const housing = new THREE.Group()
    housing.position.set(1, 2, 3)
    mount.add(housing)
    const tube = new THREE.Mesh(new THREE.BoxGeometry())
    for (const x of [-1, 0, 1]) {
      const part = tube.clone()
      part.position.x = x
      housing.add(part)
    }
    const reference = mount.clone()
    batchRigidMeshes(mount)
    const batch = mount.children.find(child => child instanceof THREE.InstancedMesh)!
    expect(batch.count).toBe(3)
    mount.rotation.y = reference.rotation.y = 1.2
    const matrix = new THREE.Matrix4()
    for (const [i, original] of reference.children[0]!.children.entries()) {
      batch.getMatrixAt(i, matrix)
      const point = batch.localToWorld(new THREE.Vector3().setFromMatrixPosition(matrix))
      expect(point.distanceTo(original.getWorldPosition(new THREE.Vector3()))).toBeLessThan(1e-5)
    }
    let disposed = false
    batch.addEventListener('dispose', () => { disposed = true })
    disposeInstances(mount)
    expect(disposed).toBe(true)
  })

  it('keeps partially visible ships and their labels at every edge', () => {
    for (const xy of [[-30, 100], [1300, 360], [640, -24], [640, 744]] as const) {
      expect(shipInViewport(enemy, [...xy], .2, 1280, 720)).toBe(true)
    }
    expect(shipInViewport(enemy, [1800, 100], .2, 1280, 720)).toBe(false)
  })

  it('keeps detail for normal play, custom designs and high zoom', () => {
    expect(useTacticalModel(player, .2)).toBe(false)
    expect(useTacticalModel(player, .2, true)).toBe(true)
    expect(useTacticalModel(player, .6, true)).toBe(false)
    expect(useTacticalModel({ ...player, designLayout: { weapons: [], structures: [] } }, .2, true)).toBe(false)
  })

  it('keeps the previous detail level between the two distant thresholds', () => {
    const length = shipContactDimensions(enemy).length
    expect(shipDetail(enemy, 39 / length, true)).toBe('distant')
    expect(shipDetail(enemy, 40 / length, true)).toBe('compact')
    expect(shipDetail(enemy, 47 / length, true, true)).toBe('distant')
    expect(shipDetail(enemy, 48 / length, true, true)).toBe('compact')
    expect(shipDetail(enemy, 221 / length, true)).toBe('full')
    expect(shipDetail(enemy, 39 / length, false)).toBe('full')
  })

  it('batches distant enemies without shrinking their waterline', () => {
    const far = createShipVisual(enemy, .05, undefined, true, true)
    const mid = createShipVisual(enemy, .05, undefined, true)
    expect(triangles(far.model)).toBeLessThan(triangles(mid.model))
    expect(far.model.children).toHaveLength(1)
    expect(far.model.userData.waterlineLength).toBe(mid.model.userData.waterlineLength)
  })

  it('preserves pivots, angles and waterline through level and zoom changes', () => {
    const compact = createShipVisual(player, .2, undefined, true)
    const full = createShipVisual(player, .3)
    rescaleShipVisual(compact, .3)
    expect(triangles(compact.model)).toBeLessThan(triangles(full.model) / 2)
    expect(compact.model.userData.waterlineLength).toBe(full.model.userData.waterlineLength)
    expect(compact.weaponMounts).toHaveLength(full.weaponMounts.length)
    expect(compact.gallery).toHaveLength(32)
    for (const [i, g] of compact.gallery.entries()) {
      const original = full.gallery[i]!
      g.axis.rotation.y = original.axis.rotation.y = g.home + .42
      g.pitch.rotation.x = original.pitch.rotation.x = .51
      const point = new THREE.Vector3(0, 0, -.12)
      expect(g.pitch.localToWorld(point.clone()).distanceTo(original.pitch.localToWorld(point))).toBeLessThan(1e-5)
    }
  })

  it('shares stock buffers while keeping independent turret poses', () => {
    const a = createShipVisual(enemy, .2, undefined, true)
    const b = createShipVisual(enemy, .2, undefined, true)
    const gunA = a.weaponMounts[0]!, gunB = b.weaponMounts[0]!
    expect((gunA.children[0] as THREE.Mesh).geometry).toBe((gunB.children[0] as THREE.Mesh).geometry)
    gunA.rotation.y += .5
    expect(gunA.rotation.y).not.toBe(gunB.rotation.y)
  })
})
