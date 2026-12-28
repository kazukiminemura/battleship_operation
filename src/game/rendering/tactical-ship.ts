import * as THREE from 'three'
import { prepareGunPitch } from './gun-pitch'
import { funnelOutlets } from './funnel-smoke'

// Tactical-scale ships share a reduced copy of their actual ship. Collapse
// sub-pixel details in local coordinates, keeping each turret on its own pivot.
const paint = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide })
const timber = new THREE.Color(0xb69369)
const hull = new THREE.Color(0x708088)

function compactMesh(root: THREE.Object3D, cell: number) {
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  const local = root.matrixWorld.clone().invert()
  const v = new THREE.Vector3()
  root.traverseVisible(node => {
    if (!(node instanceof THREE.Mesh)) return
    const mesh = node as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
    const transform = new THREE.Matrix4().multiplyMatrices(local, mesh.matrixWorld)
    const color = node.name === 'blender-surface-hull-timber' ? timber :
      node.name === 'blender-surface-hull-paint' ? hull : mesh.material.color
    const { index } = mesh.geometry
    const attribute = mesh.geometry.getAttribute('position')
    const colorsByVertex = mesh.material.vertexColors ? mesh.geometry.getAttribute('color') : undefined
    const clusters = new Map<number, number>()
    const remap = new Uint32Array(attribute.count)
    for (let i = 0; i < attribute.count; i++) {
      v.fromBufferAttribute(attribute, i).applyMatrix4(transform)
      const key = Math.round(v.x / cell) * 1048576 + Math.round(v.y / cell) * 1024 + Math.round(v.z / cell)
      let id = clusters.get(key)
      if (id === undefined) {
        id = positions.length / 3
        clusters.set(key, id)
        positions.push(v.x, v.y, v.z)
        if (colorsByVertex) {
          colors.push(color.r * colorsByVertex.getX(i), color.g * colorsByVertex.getY(i), color.b * colorsByVertex.getZ(i))
        } else colors.push(color.r, color.g, color.b)
      }
      remap[i] = id
    }
    const vertex = (i: number) => remap[index ? index.getX(i) : i]!
    const count = mesh.geometry.userData.tacticalIndexCount ?? index?.count ?? attribute.count
    for (let i = 0; i < count; i += 3) {
      const a = vertex(i), b = vertex(i + 1), c = vertex(i + 2)
      if (a !== b && b !== c && c !== a) indices.push(a, b, c)
    }
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return new THREE.Mesh(geometry, paint)
}

// The armoured guard carries 32 twin/triple AA assemblies. Keep both axes
// live, but share reduced housings and barrels instead of drawing full-size
// fittings and their individual shadow casters on a 40–220 pixel ship.
const galleryParts = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>()
function simplifyGallery(axis: THREE.Object3D) {
  axis.traverseVisible(part => {
    if (!(part instanceof THREE.Mesh)) return
    let geometry = galleryParts.get(part.geometry)
    if (!geometry) {
      geometry = compactMesh(part, part.parent === axis ? .043 : .009).geometry
      galleryParts.set(part.geometry, geometry)
    }
    part.geometry = geometry
    part.material = paint
    part.castShadow = part.receiveShadow = false
  })
}

export function tacticalShip(source: THREE.Group, distant = false): THREE.Group {
  source.updateMatrixWorld(true)
  const result = source.clone(false)
  result.userData.funnelOutlets = source.userData.funnelOutlets ?? funnelOutlets(source)
  // At this distance even a main turret is only a few pixels across. Keep
  // the actual silhouette but draw the entire ship as one shared mesh.
  if (distant) {
    result.add(compactMesh(source, source.userData.waterlineLength / 42))
    return result
  }
  // Keep independent Blender yaw/pitch axes. Bake only their fixed parent
  // transforms so the same combat angles can be applied at both detail levels.
  for (const axis of [...source.getObjectsByProperty('name', 'aa-yaw'), ...source.getObjectsByProperty('name', 'drill-rotor')]) {
    if (axis.name === 'aa-yaw') simplifyGallery(axis)
    const support = new THREE.Group()
    support.matrixAutoUpdate = false
    support.matrix.copy(source.matrixWorld).invert().multiply(axis.parent!.matrixWorld)
    support.add(axis)
    result.add(support)
  }
  const step = source.userData.waterlineLength / 74
  for (const child of source.children.slice()) {
    if (!(child instanceof THREE.Group && child.userData.weaponId)) continue
    const mount = child.clone(false)
    const axis = prepareGunPitch(child)
    if (axis) {
      axis.updateWorldMatrix(true, true)
      const pitch = axis.clone(false)
      pitch.add(compactMesh(axis, step * .12))
      mount.add(pitch)
      axis.removeFromParent()
    }
    mount.add(compactMesh(child, step * .35))
    result.add(mount)
    source.remove(child)
  }
  result.add(compactMesh(source, step))
  return result
}
