import { ConvexHull } from 'three/examples/jsm/math/ConvexHull.js'
import * as THREE from 'three'
import { destroyer, cruiser, battleship } from './ship-models'
import { deckWaterway } from './naval-geometry'
import { broadsideFinish, navalFinishTexture, weatherDeckFinish } from './naval-finish'

const kits = { destroyer, cruiser, battleship }
export type FleetKind = keyof typeof kits
type Part = keyof typeof battleship.parts
const steelFinish = navalFinishTexture()
const palette: Record<string, THREE.Material> = {
  canvas: new THREE.MeshStandardMaterial({ color: 0x9f9887, roughness: .97 }),
  steel: new THREE.MeshStandardMaterial({ color: 0x53636a, metalness: .38, roughness: .53 }),
  paint: new THREE.MeshStandardMaterial({ color: 0x869297, map: steelFinish, bumpMap: steelFinish, bumpScale: 0.004, roughness: 0.78, metalness: 0.18 }),
  edge: new THREE.MeshStandardMaterial({ color: 0x9ba5a6, map: steelFinish, roughness: 0.65, metalness: 0.35 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x20292a, roughness: 0.60, metalness: 0.35 }),
  red: new THREE.MeshStandardMaterial({ color: 0x702d25, roughness: 0.82, metalness: 0.1 }),
  deck: weatherDeckFinish(false),
  timber: weatherDeckFinish(true),
  glass: new THREE.MeshStandardMaterial({ color: 0x244951, roughness: 0.2, metalness: 0.6 }),
}

type Surface = typeof battleship.parts.hull[number]

// Split only the triangle indices at the windlasses. Both deck materials use
// the same immutable vertex buffers, including the seam on the rising bow.
function weatherDeck(data: Surface, kit: typeof battleship) {
  const length = kit.referenceLength
  const deck = blenderGeometry(data)
  const uv = deck.getAttribute('uv')
  const metres = kit.dimensions.length / length
  const pos = deck.getAttribute('position')
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) * metres, pos.getZ(i) * metres)
  const waterway = deckWaterway(deck, metres)
  if (data.material === 'deck') return [surfaceMesh(deck, 'deck', 'hull'), waterway]

  const planks: number[] = [], steel: number[] = []
  const seam = length * .37
  const x = (vertex: number) => data.positions[3 * vertex]!
  for (let i = 0; i < data.indices.length; i += 3) {
    const a = data.indices[i]!, b = data.indices[i + 1]!, c = data.indices[i + 2]!
    const target = Math.min(x(a), x(b), x(c)) >= seam ? steel : planks
    target.push(a, b, c)
  }
  deck.setIndex(planks)
  const bow = new THREE.BufferGeometry().setIndex(steel)
  for (const [key, attribute] of Object.entries(deck.attributes)) bow.setAttribute(key, attribute)
  return [surfaceMesh(deck, 'timber', 'hull'), surfaceMesh(bow, 'deck', 'hull'), waterway]
}

function blenderGeometry(data: Surface, indices = data.indices): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(data.normals, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(data.uv, 2))
  geometry.setIndex(indices)
  geometry.computeBoundingSphere()
  return geometry
}

function surfaceMesh(geometry: THREE.BufferGeometry, finish: string, part?: Part, material = palette[finish]) {
  if (!material) throw new Error(`Unknown Blender material: ${finish}`)
  const mesh = new THREE.Mesh(geometry, material)
  if (part) mesh.name = `blender-surface-${part}-${finish}`
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

export function blenderEquipment(name: string, surfaces: Surface[]): THREE.Group {
  const group = new THREE.Group()
  group.name = name
  group.userData.assetSource = 'Blender'
  for (const data of surfaces) group.add(surfaceMesh(blenderGeometry(data), data.material))
  return group
}

// Raised armour over the parallel midbody, tapering into the shell before
// the bow sheer. Widths follow the waterline and first strake in the loft.
function armourBelt(kit: typeof battleship, thickness: number) {
  const { referenceLength: length, dimensions } = kit
  const beam = length * dimensions.beam / dimensions.length / 2
  const height = length * kit.freeboardRatio / .44
  const positions: number[] = [], indices: number[] = []
  for (const side of [-1, 1]) {
    for (const [u, taper] of [[.22, 0], [.26, 1], [.57, 1], [.60, 0]] as const) {
      const offset = beam * thickness * taper
      const start = positions.length / 3
      for (const [level, width, lip] of [[0, .944, 0], [.018, .947, 1], [.148, .968, 1], [.16, .969, 0]] as const) {
        positions.push((u - .5) * length, level * height, side * (beam * width + lip * offset))
      }
      if (u === .22) continue
      for (let i = start; i < start + 3; i++) {
        const face = [i - 4, i, i + 1, i - 4, i + 1, i - 3]
        indices.push(...(side > 0 ? face : face.reverse()))
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const belt = new THREE.Mesh(geometry, palette['steel'])
  belt.name = 'waterline-armour'
  belt.receiveShadow = true
  return belt
}

// Immutable, shared GPU buffers: creating another ship does not reparse/rebuild
// the Blender mesh. No async arrival can overwrite a user's newer design.
const templates = new Map<string, THREE.Group>()
export function blenderShipPart(kind: FleetKind, part: Part, scale = 1): THREE.Group {
  const kit = kits[kind]
  const key = `${kind}/${part}`
  let template = templates.get(key)
  if (!template) {
    template = new THREE.Group()
    template.name = `blender-${part}`
    template.userData.hullKind = kind
    template.userData.assetSource = 'Blender'
    for (const data of kit.parts[part]) {
      if (part === 'hull' && (data.material === 'timber' || data.material === 'deck')) {
        template.add(...weatherDeck(data, kit))
        continue
      }
      const geometry = blenderGeometry(data)
      let material: THREE.Material | undefined
      if (part === 'hull' && data.material === 'paint') {
        // Project both sides along the beam, including the curved bow and stern.
        const uv = geometry.getAttribute('uv')
        const pos = geometry.getAttribute('position')
        for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i), pos.getY(i))

        const shell = broadsideFinish(kit.referenceLength, kit.freeboardRatio)
        material = new THREE.MeshStandardMaterial({ map: shell, bumpMap: shell, bumpScale: .006, roughness: .63, metalness: .12 })
      }
      template.add(surfaceMesh(geometry, data.material, part, material))
    }
    if (part === 'hull' && kind !== 'destroyer') {
      template.add(armourBelt(kit, kind === 'battleship' ? .021 : .012))
    }
    templates.set(key, template)
  }
  const result = template.clone(true)
  result.scale.setScalar(scale)
  return result
}

export const BLENDER_REFERENCE_LENGTH = battleship.referenceLength

export function blenderBattleshipPart(part: Part, scale = 1): THREE.Group {
  return blenderShipPart('battleship', part, scale)
}

// Keep the original shell for wake projection even when the tactical mesh
// merges the deck, fittings and hull into a single draw call.
const shellEnds = new Map<string, THREE.Vector3[]>()
export function shellEnd(kind: FleetKind, direction: number) {
  const key = kind + '/' + direction
  const existing = shellEnds.get(key)
  if (existing) return existing
  const vertices = new Map<string, THREE.Vector3>()
  for (const { material, positions } of kits[kind].parts.hull) {
    if (material !== 'paint' && material !== 'red' && material !== 'dark') continue
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i]!, y = positions[i + 1]!, z = positions[i + 2]!
      if (x * direction < BLENDER_REFERENCE_LENGTH * .14 || (material === 'dark' && y > 0)) continue
      vertices.set([x, y, z].join('/'), new THREE.Vector3(x, y, z))
    }
  }
  // Interior vertices cannot appear on the projected outline at any heading.
  const hull = new ConvexHull().setFromPoints([...vertices.values()])
  const points = [...new Set(hull.faces.flatMap(face => [face.edge.head().point, face.edge.next.head().point, face.edge.prev.head().point]))]
  shellEnds.set(key, points)
  return points
}
