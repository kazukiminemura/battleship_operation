import * as THREE from 'three'
import { loadMesh } from './mesh-deltas'
import { navalPaintFinish, plateUV } from './naval-finish'

type Hull = 'hayate' | 'tengai' | 'yamato'
type Part = Hull | 'mantlet' | 'jacket'
interface Surface {
  material: 'hull' | 'plate' | 'lamps'
  positions: number[]
  normals: number[]
  cavity?: number[]
  colors: number[]
  indices: number[]
}
interface Kit {
  palette: number[]
  parts: Record<Part, Surface[]>
  outlets: Record<Hull, [number, number, number, number][]>
  bridges: Record<Hull, [number, number, number]>
}

// Use the fleet's gzip/delta build step. The source stays readable by Vitest.
const models = import.meta.env.DEV
  ? import.meta.glob<Kit>('../../assets/flagships/flagships.json', { eager: true, import: 'default' })
  : import.meta.glob<string>('../../assets/flagships/flagships.json', { eager: true, query: '?url&mesh', import: 'default' })

const kit = await loadMesh<Kit>(models['../../assets/flagships/flagships.json'], 'Flagships')
const palette = kit.palette.map(rgb => new THREE.Color(rgb))
const paint = navalPaintFinish(0xffffff)
paint.vertexColors = true
const lamps = new THREE.MeshBasicMaterial({ vertexColors: true })
const parts = new Map<Part, THREE.Group>()

function component(part: Part) {
  let template = parts.get(part)
  if (!template) {
    template = new THREE.Group()
    for (const { material, colors, positions, normals, indices, cavity } of kit.parts[part]) {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      geometry.setIndex(indices)
      const rgb = new Float32Array(positions.length)
      const tone = new THREE.Color()
      colors.forEach((color, i) => {
        const ambient = 1 - .043 * (cavity?.[i] ?? 0)
        tone.copy(palette[color]!).multiplyScalar(ambient).toArray(rgb, i * 3)
      })
      geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3))
      const lit = material === 'lamps'
      if (lit) {
        // The sinking sequence reuses these buffers with a lit, clipped steel shader.
        geometry.computeVertexNormals()
      } else {
        geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
        plateUV(geometry, 1 / 12, 1 / 11)
      }
      geometry.computeBoundingSphere()
      const mesh = new THREE.Mesh(geometry, lit ? lamps : paint)
      mesh.name = 'flagship-' + material
      mesh.castShadow = mesh.receiveShadow = !lit
      template.add(mesh)
    }
    parts.set(part, template)
  }
  return template.clone()
}

export function flagshipShell(hull: Hull, unit: number) {
  const model = component(hull)
  model.scale.setScalar(unit)
  const bridge = new THREE.Object3D()
  bridge.name = 'flagship-bridge'
  bridge.position.fromArray(kit.bridges[hull]).multiplyScalar(unit)
  const outlets = kit.outlets[hull].map(([x, y, z, radius]) =>
    ({ x: x * unit, y: y * unit, z: z * unit, radius: radius * unit }))
  // Keep wake points in model coordinates and scale only the combat label anchor.
  const ends: Record<number, THREE.Vector3[]> = { 1: [], [-1]: [] }
  const peak = new THREE.Vector3()
  for (const mesh of model.children as THREE.Mesh[]) {
    const vertices = mesh.geometry.getAttribute('position')
    const shell = mesh === model.children[0]
    for (let i = 0; i < vertices.count; i++) {
      const y = vertices.getY(i)
      if (y > peak.y) peak.fromBufferAttribute(vertices, i)
      if (!shell || y < 0) continue
      const x = vertices.getX(i)
      if (Math.abs(x) > 48) ends[Math.sign(x)]!.push(new THREE.Vector3(x, y, vertices.getZ(i)))
    }
  }
  return { model, bridge, outlets, ends, peak: peak.multiplyScalar(unit) }
}

export function fitHeavyArmor(mount: THREE.Object3D, unit: number) {
  const shield = component('mantlet')
  shield.name = 'flagship-mantlet'
  shield.scale.setScalar(unit)
  mount.add(shield)
  // The twin barrel groups already carry the gun kit's metre scale and pitch transform.
  for (const index of [1, 2]) {
    const tube = mount.getObjectByName('gun-barrel-' + index)
    if (!tube) continue
    const jacket = component('jacket')
    jacket.name = 'flagship-jacket'
    tube.add(jacket)
  }
}
