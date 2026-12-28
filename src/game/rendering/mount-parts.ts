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

// The historical kit builds individual cleats, davits, boats and mast poles.
// Only these direct, unnamed solids are rigid. Keep the bridge, funnels,
// signal lines and every moving pivot intact for targeting and smoke.
export function batchDeckFittings(model: THREE.Group) {
  for (const root of model.children) {
    if (!root.name.startsWith('historical-')) continue
    const finishes = new Map<THREE.Material, THREE.Mesh[]>()
    for (const child of root.children) {
      if (!(child instanceof THREE.Mesh) || child.name || child.children.length || !child.visible ||
          child instanceof THREE.InstancedMesh || Array.isArray(child.material) || child.material.transparent) continue
      const parts = finishes.get(child.material)
      if (parts) parts.push(child)
      else finishes.set(child.material, [child])
    }
    for (const [material, parts] of finishes) {
      if (parts.length < 2) continue
      const geometry = mergeGeometries(parts.map(part => {
        part.updateMatrix()
        return part.geometry.clone().applyMatrix4(part.matrix)
      }))
      const mesh = new THREE.Mesh(geometry, material)
      mesh.name = 'deck-fittings'
      mesh.castShadow = mesh.receiveShadow = true
      root.remove(...parts)
      root.add(mesh)
    }
  }
  return model
}

function matchingParts(model: THREE.Object3D, axes: readonly THREE.Object3D[]) {
  const parts = new Map<string, THREE.Mesh[]>()
  const sign = Math.sign(model.matrixWorld.determinant())
  const seen = new Set<THREE.Mesh>()
  for (const axis of axes) axis.traverseVisible(mesh => {
    if (!(mesh instanceof THREE.Mesh) || mesh.children.length || Array.isArray(mesh.material) ||
        mesh.material.transparent || mesh instanceof THREE.InstancedMesh || seen.has(mesh) ||
        mesh.matrixWorld.determinant() * sign <= 0) return
    seen.add(mesh)
    const key = [mesh.geometry.id, mesh.material.id, mesh.castShadow, mesh.receiveShadow].join('/')
    const group = parts.get(key) ?? []
    group.push(mesh)
    parts.set(key, group)
  })
  return parts.values()
}

function instancesFor(meshes: THREE.Mesh[]) {
  const first = meshes[0]!
  const instances = new THREE.InstancedMesh(first.geometry, first.material, meshes.length)
  instances.castShadow = first.castShadow
  instances.receiveShadow = first.receiveShadow
  return instances
}

// Only group parts that move together: an entire dock preview or one rotating mount.
export function batchRigidMeshes(root: THREE.Group) {
  root.updateMatrixWorld(true)
  const inverse = root.matrixWorld.clone().invert()
  const local = new THREE.Matrix4()
  for (const meshes of matchingParts(root, [root])) {
    if (meshes.length < 2) continue
    const instances = instancesFor(meshes)
    meshes.forEach((mesh, i) => {
      instances.setMatrixAt(i, local.multiplyMatrices(inverse, mesh.matrixWorld))
      mesh.removeFromParent()
    })
    root.add(instances)
  }
}

// A battery of identical mounts can share draw calls even though the yaw
// and pitch axes move independently. Leave the source transforms in place
// for aiming and feed their current poses to instances in ship-local space.
export function batchMovingGuns(model: THREE.Object3D, axes: readonly THREE.Object3D[]) {
  model.updateWorldMatrix(true, true)
  const batteries: { batch: THREE.InstancedMesh; sources: THREE.Mesh[] }[] = []
  for (const sources of matchingParts(model, axes)) {
    if (sources.length < 3) continue
    const batch = instancesFor(sources)
    batch.name = 'trained-battery'
    batch.frustumCulled = false
    batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    for (const source of sources) source.visible = false
    model.add(batch)
    batteries.push({ batch, sources })
  }

  if (!batteries.length) return
  const inverse = new THREE.Matrix4(), pose = new THREE.Matrix4()
  return () => {
    model.updateWorldMatrix(true, true)
    inverse.copy(model.matrixWorld).invert()
    for (const { batch, sources } of batteries) {
      for (let i = 0; i < sources.length; i++) {
        batch.setMatrixAt(i, pose.multiplyMatrices(inverse, sources[i]!.matrixWorld))
      }
      batch.instanceMatrix.needsUpdate = true
    }
  }
}

export function disposeInstances(root: THREE.Group) {
  root.traverse(part => {
    if (part instanceof THREE.InstancedMesh) part.dispose()
    if (part instanceof THREE.LineSegments && part.name === 'signal-rigging') part.geometry.dispose()
  })
}
