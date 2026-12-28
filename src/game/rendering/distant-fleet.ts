import * as THREE from 'three'
import type { ShipVisual } from './combat-ship-visual'

const mirror = new THREE.Matrix4().makeScale(-1, 1, 1)
const positive = new THREE.Matrix4()

// A distant ship contributes one hull. Mid-range hulls also have independent
// rotating parts. The compact templates share geometry and its single finish.
// Retain the logical hierarchy for wake anchors, searchlights and HUD queries.
export class DistantFleet extends THREE.Group {
  private readonly sources = new WeakMap<ShipVisual, THREE.Mesh[]>()
  private readonly batches = new Map<THREE.BufferGeometry, THREE.InstancedMesh>()

  begin() {
    for (const batch of this.batches.values()) batch.count = 0
  }

  addShip(visual: ShipVisual) {
    visual.group.updateWorldMatrix(false, true)
    let parts = this.sources.get(visual)
    if (!parts) {
      parts = []
      visual.model.traverseVisible(part => { if (part instanceof THREE.Mesh) parts!.push(part) })
      this.sources.set(visual, parts)
    }
    for (const part of parts) this.append(part)
    if (visual.shadow.visible) this.append(visual.shadow)
    const lights = visual.searchlights?.lights
    if (lights?.visible) {
      for (const beam of lights.children) if (beam instanceof THREE.Mesh) this.append(beam)
    }
  }

  private append(source: THREE.Mesh) {
    let batch = this.batches.get(source.geometry)
    if (!batch || batch.count === batch.instanceMatrix.count) {
      const next = new THREE.InstancedMesh(source.geometry, source.material, batch ? batch.count * 2 : 16)
      next.frustumCulled = false
      next.matrixAutoUpdate = false
      next.count = batch?.count ?? 0
      next.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      // Three requires positive determinants on individual instances. The
      // starboard/Y flip belongs on the shared parent for lamps and shadows.
      if (source.matrixWorld.determinant() < 0) next.matrix.copy(mirror)
      if (batch) {
        next.instanceMatrix.array.set(batch.instanceMatrix.array)
        this.remove(batch)
        batch.dispose()
      }
      this.add(next)
      this.batches.set(source.geometry, next)
      batch = next
    }
    batch.setMatrixAt(batch.count++, positive.multiplyMatrices(batch.matrix, source.matrixWorld))
  }

  commit() {
    for (const batch of this.batches.values()) {
      batch.visible = batch.count > 0
      if (!batch.visible) continue
      const matrix = batch.instanceMatrix
      matrix.clearUpdateRanges()
      matrix.addUpdateRange(0, batch.count * 16)
      matrix.needsUpdate = true
    }
  }
}
