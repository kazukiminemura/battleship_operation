import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Batch static details per finish while leaving each moving barrel measurable.
export class MountParts {
  private batches = new Map<THREE.Material, THREE.BufferGeometry[]>()

  add(material: THREE.Material, geometry: THREE.BufferGeometry, x: number, y: number, z: number) {
    const batch = this.batches.get(material) ?? []
    batch.push(geometry.translate(x, y, z))
    this.batches.set(material, batch)
  }

  box(material: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) {
    this.add(material, new THREE.BoxGeometry(w, h, d), x, y, z)
  }

  disc(material: THREE.Material, radius: number, length: number, x: number, y: number, z: number) {
    this.add(material, new THREE.CylinderGeometry(radius, radius, length, 20).rotateX(-Math.PI / 2), x, y, z)
  }

  /** Open muzzle facing -Z. All dimensions, including bore diameter, are metres. */
  tube(material: THREE.Material, bore: number, length: number, x: number, y: number, z: number, radius = bore * .8) {
    const end = length / 2
    const profile = [
      new THREE.Vector2(radius, -end), new THREE.Vector2(radius, end),
      new THREE.Vector2(bore / 2, end), new THREE.Vector2(bore / 2, -end),
    ]
    this.add(material, new THREE.LatheGeometry(profile, 20).rotateX(-Math.PI / 2), x, y, z)
  }

  build(name: string) {
    const group = new THREE.Group()
    group.name = name
    for (const [material, parts] of this.batches) {
      const mesh = new THREE.Mesh(mergeGeometries(parts), material)
      mesh.castShadow = mesh.receiveShadow = true
      group.add(mesh)
    }
    return group
  }
}
