import { ConvexHull } from 'three/examples/jsm/math/ConvexHull.js'
import * as THREE from 'three'
import destroyer from './assets/destroyer-kit.json'
import cruiser from './assets/cruiser-kit.json'
import battleship from './assets/battleship-kit.json'
import { timberTexture } from './naval-geometry'
import { broadsideFinish, navalFinishTexture } from './naval-finish'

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
  deck: new THREE.MeshStandardMaterial({ color: 0x606d72, map: steelFinish, roughness: .8 }),
  timber: new THREE.MeshStandardMaterial({ color: 0xeee4d5, map: timberTexture(), roughness: 0.9 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x244951, roughness: 0.2, metalness: 0.6 }),
}

type Surface = typeof battleship.parts.hull[number]

function blenderGeometry(data: Surface): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(data.normals, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(data.uv, 2))
  geometry.setIndex(data.indices)
  geometry.computeBoundingSphere()
  return geometry
}

export function blenderEquipment(name: string, surfaces: Surface[]): THREE.Group {
  const group = new THREE.Group()
  group.name = name
  group.userData.assetSource = 'Blender'
  for (const data of surfaces) {
    const material = palette[data.material]
    if (!material) throw new Error(`Unknown Blender material: ${data.material}`)
    const mesh = new THREE.Mesh(blenderGeometry(data), material)
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
  }
  return group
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
      const geometry = blenderGeometry(data)
      let material = palette[data.material]
      const isShell = part === 'hull' && data.material === 'paint'
      if (isShell) {
        // Project both sides along the beam, including the curved bow and stern.
        const uv = geometry.getAttribute('uv')
        const pos = geometry.getAttribute('position')
        for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i), pos.getY(i))

        const shell = broadsideFinish(kit.referenceLength, kit.freeboardRatio)
        material = new THREE.MeshStandardMaterial({ map: shell, bumpMap: shell, bumpScale: .006, roughness: .63, metalness: .12 })
      }
      const mesh = new THREE.Mesh(geometry, material)
      mesh.name = `blender-surface-${part}-${data.material}`
      mesh.castShadow = true; mesh.receiveShadow = true
      template.add(mesh)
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
