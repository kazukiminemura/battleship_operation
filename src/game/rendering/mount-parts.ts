import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

type Point = [number, number, number]

// Keep the cardinal points and full bore diameter even on the smallest fittings.
function radialSegments(radius: number) {
  return radius <= .05 ? 8 : radius <= .15 ? 12 : 20
}

// Batch solid-colour fittings per finish. Moving parts use separate batches.
export class MountParts {
  private batches = new Map<THREE.Material, THREE.BufferGeometry[]>()
  private clearance?: Map<THREE.Material, number>

  add(material: THREE.Material, geometry: THREE.BufferGeometry, x = 0, y = 0, z = 0) {
    // Give extruded plates an index instead of expanding every indexed primitive.
    if (!geometry.index) geometry.setIndex(Array.from({ length: geometry.getAttribute('position').count }, (_, i) => i))
    if (x || y || z) geometry.translate(x, y, z)
    const batch = this.batches.get(material) ?? []
    batch.push(geometry.deleteAttribute('uv'))
    this.batches.set(material, batch)
  }

  box(material: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) {
    this.add(material, new THREE.BoxGeometry(w, h, d), x, y, z)
  }

  rod(material: THREE.Material, a: Point, b: Point, radius: number, sides: number, open = true) {
    const dir = new THREE.Vector3(...b).sub(new THREE.Vector3(...a))
    const geometry = new THREE.CylinderGeometry(radius, radius, dir.length(), sides, 1, open)
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()))
    this.add(material, geometry, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
  }

  disc(material: THREE.Material, radius: number, length: number, x: number, y: number, z: number) {
    this.add(material, new THREE.CylinderGeometry(radius, radius, length, radialSegments(radius)).rotateX(-Math.PI / 2), x, y, z)
  }

  /** Open muzzle facing -Z. All dimensions, including bore diameter, are metres. */
  tube(material: THREE.Material, bore: number, length: number, x: number, y: number, z: number, radius = bore * .8) {
    const end = length / 2
    const profile = [
      new THREE.Vector2(radius, -end), new THREE.Vector2(radius, end),
      new THREE.Vector2(bore / 2, end), new THREE.Vector2(bore / 2, -end),
    ]
    this.add(material, new THREE.LatheGeometry(profile, radialSegments(radius)).rotateX(-Math.PI / 2), x, y, z)
  }

  // The index buffer keeps insertion order within each finish. Detail added
  // after this point shares the draw calls but never limits gun traverse.
  finishClearance() {
    this.clearance = new Map()
    for (const [material, parts] of this.batches) {
      this.clearance.set(material, parts.reduce((n, g) => n + g.index!.count, 0))
    }
  }

  build(name: string) {
    const group = new THREE.Group()
    group.name = name
    for (const [material, parts] of this.batches) {
      const mesh = new THREE.Mesh(parts.length === 1 ? parts[0]! : mergeGeometries(parts), material)
      if (this.clearance) mesh.geometry.userData.clearanceIndexCount = this.clearance.get(material) ?? 0
      mesh.castShadow = mesh.receiveShadow = true
      group.add(mesh)
    }
    return group
  }
}

// Only group parts that move together: an entire dock preview or one rotating mount.
export function batchRigidMeshes(root: THREE.Group) {
  root.updateMatrixWorld(true)
  const sign = Math.sign(root.matrixWorld.determinant())
  const inverse = root.matrixWorld.clone().invert()
  const local = new THREE.Matrix4()
  const batches = new Map<string, THREE.Mesh[]>()
  root.traverseVisible(mesh => {
    if (!(mesh instanceof THREE.Mesh) || mesh.children.length || Array.isArray(mesh.material)
      || mesh.material.transparent || mesh instanceof THREE.InstancedMesh || mesh.matrixWorld.determinant() * sign <= 0) return
    const key = [mesh.geometry.id, mesh.material.id, mesh.castShadow, mesh.receiveShadow].join('/')
    const batch = batches.get(key) ?? []
    batch.push(mesh)
    batches.set(key, batch)
  })
  for (const meshes of batches.values()) {
    if (meshes.length < 2) continue
    const first = meshes[0]!
    const instances = new THREE.InstancedMesh(first.geometry, first.material, meshes.length)
    instances.castShadow = first.castShadow
    instances.receiveShadow = first.receiveShadow
    meshes.forEach((mesh, i) => {
      instances.setMatrixAt(i, local.multiplyMatrices(inverse, mesh.matrixWorld))
      mesh.removeFromParent()
    })
    root.add(instances)
  }
}

export function disposeInstances(root: THREE.Group) {
  root.traverse(part => {
    if (part instanceof THREE.InstancedMesh) part.dispose()
    if (part instanceof THREE.LineSegments && part.name === 'signal-rigging') part.geometry.dispose()
  })
}
