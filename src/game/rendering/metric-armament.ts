import { wartimeHousing } from './wartime-housing'
import { ballisticProfile } from '../simulation/gun-profiles'
import { MODEL_UNITS_PER_METRE } from '../data/ship-dimensions'
import * as THREE from 'three'
import { armament as kit } from './ship-models'
import { blenderEquipment } from './blender-battleship'
import { energyMount } from './energy-mount'
import { aaMount } from './aa-mount'
import { torpedoMount } from './torpedo-mount'
import { openSecondary } from './open-secondary'

export { MODEL_UNITS_PER_METRE }
type Part = keyof typeof kit.parts

// Only these legacy layouts store the crosswise rack as rotation zero.
export function isMetricLauncher(id: string) {
  return /^weapon\.torpedo\.(533mm\.basic|610mm\.(dd|cl|bb))$/.test(id)
}

const templates = new Map<Part, THREE.Group>()
function component(part: Part): THREE.Group {
  let template = templates.get(part)
  if (!template) {
    template = blenderEquipment(part, kit.parts[part])
    templates.set(part, template)
  }
  return template.clone(true)
}

// Historical kits carry their own measured length including the breech.
// Generated models use their nominal L/D. Both use the same bore-based housing.
const traditionalLengths: Record<string, number> = {
  'weapon.gun.127mm.twin': 6.483, 'weapon.gun.127mm.ap': 6.483,
  'weapon.secondary.127mm.twin': 5.284, 'weapon.secondary.127mm.bb': 5.284,
  'weapon.gun.203mm': 10.31, 'weapon.gun.460mm': 21.13,
}
const estimatedBores: Record<string, number> = {
  'weapon.gun.40mm.boat': 40, 'weapon.gun.76mm.patrol': 76,
  'weapon.gun.68lb': 206, 'weapon.gun.90lb': 226, 'weapon.gun.110lb': 242,
}

type GunKit = 'highAngle' | 'light' | 'medium' | 'heavy'
const shellCache = new Map<string, THREE.Group>()

// The kit combines the circular race and the shield into the same materials.
// Scale the race uniformly even when the gunhouse widens for extra cradles.
function gunhouse(key: GunKit, width: number, depth: number) {
  const cacheKey = [key, width, depth].join('/')
  let template = shellCache.get(cacheKey)
  if (!template) {
    const spec = kit.specs[key]
    const race = Math.min(width, depth) / spec.width
    const surfaces = kit.parts[`${key}Housing`].map(surface => {
      const positions = surface.positions.slice()
      // build_armament.py joins the race (paint to 19%, seal and lip to 22%)
      // and shield (paint from 20%) in a single mesh per material.
      const cutoff = spec.height * (surface.material === 'paint' ? .195 : .23)
      for (let i = 0; i < positions.length; i += 3) {
        const base = positions[i + 1]! < cutoff
        positions[i] = positions[i]! * (base ? race : width / spec.width)
        positions[i + 2] = positions[i + 2]! * (base ? race : depth / spec.depth)
      }
      return { ...surface, positions }
    })
    template = blenderEquipment(key + 'Housing', surfaces)
    shellCache.set(cacheKey, template)
  }
  return template.clone()
}

const longTubes = new Map<string, THREE.Group>()

// Extend the chase, leaving the breech, spray cover and muzzle ring intact.
function gunTube(key: GunKit, extra: number) {
  const part = `${key}Barrel` as const
  if (extra <= 0) return component(part)
  const cacheKey = [key, extra].join('/')
  let template = longTubes.get(cacheKey)
  if (!template) {
    const spec = kit.specs[key]
    const start = spec.depth * .47 + spec.caliber * 1.5
    const end = spec.overall - spec.depth * .245 - spec.caliber * 3.1
    template = blenderEquipment(part, kit.parts[part].map(surface => {
      const positions = surface.positions.slice()
      for (let i = 2; i < positions.length; i += 3) {
        const z = positions[i]!
        positions[i] = z - extra * THREE.MathUtils.clamp((-z - start) / (end - start), 0, 1)
      }
      return { ...surface, positions }
    }))
    longTubes.set(cacheKey, template)
  }
  return template.clone()
}

const plate = new THREE.BoxGeometry()
const armor = new THREE.MeshStandardMaterial({ color: 0x4c585e, metalness: .28, roughness: .67 })
const slit = new THREE.MeshStandardMaterial({ color: 0x111d24, roughness: .32 })
function fitting(parent: THREE.Group, name: string, x: number, y: number, z: number,
  w: number, h: number, d: number, material = armor) {
  const mesh = new THREE.Mesh(plate, material)
  mesh.name = name
  mesh.position.set(x, y, z)
  mesh.scale.set(w, h, d)
  mesh.castShadow = mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

function gunBattery(id: string, count: number) {
  const profile = ballisticProfile(id)
  const mm = profile?.caliber ?? estimatedBores[id]
  if (!mm) return
  const secondary = id.startsWith('weapon.secondary.')
  const key = mm <= 140 ? (secondary ? 'highAngle' : 'light') : mm <= 280 ? 'medium' : 'heavy'
  const spec = kit.specs[key]
  const baseId = id.replace(/\.(forward|center|aft|port|starboard)$/, '')
  const bore = baseId === 'weapon.gun.203mm' ? .2032 : mm / 1000
  const kitScale = bore / spec.caliber
  const length = traditionalLengths[baseId] ?? bore * (profile?.barrelLength ?? 30)
  if (secondary && mm < 100) return openSecondary(bore, length, count)
  const longitudinal = Math.min(kitScale, length / spec.overall)
  // The outer spray covers are 5.51 bores wide. Widen the turret for extra
  // cradles rather than squeezing the muzzles into a fixed-size gunhouse.
  const reference = key === 'heavy' ? 3 : 2
  const pitch = Math.max(5.8 * bore, spec.pitch * kitScale * Math.max(.63, 1 - .1 * Math.max(0, count - reference)))
  const width = Math.max(spec.width * kitScale * (1 + (secondary ? .13 : .095) * (count - reference)), (count - 1) * pitch + 9 * bore)
  const height = spec.height * kitScale
  const depth = spec.depth * longitudinal
  const model = new THREE.Group()
  const assembly = new THREE.Group()
  assembly.name = 'blender-' + key
  assembly.scale.setScalar(MODEL_UNITS_PER_METRE)
  model.add(assembly)
  // Paired cradles on four-gun heavy mounts leave room for the centre partition.
  const paired = !secondary && key === 'heavy' && count === 4
  const axes = Array.from({ length: count }, (_, i) =>
    (i - (count - 1) / 2) * pitch + (paired ? (i < 2 ? -1 : 1) * .36 * bore : 0))
  const housing = secondary
    ? secondaryHousing(key, width, height, depth, kitScale, bore, pitch, count)
    : wartimeHousing(mm, width, height, depth, axes)
  assembly.add(housing)
  axes.forEach((x, i) => {
    const tube = gunTube(key, length / longitudinal - spec.overall)
    tube.name = 'gun-barrel-' + (i + 1)
    tube.scale.set(kitScale, kitScale, longitudinal)
    tube.position.x = x
    assembly.add(tube)
  })
  return { model, width: Math.min(width, depth) * MODEL_UNITS_PER_METRE }
}

function secondaryHousing(key: GunKit, width: number, height: number, depth: number,
  kitScale: number, bore: number, pitch: number, count: number) {
  const housing = new THREE.Group()
  housing.name = 'gun-turret-housing'
  const shell = gunhouse(key, width / kitScale, depth / kitScale)
  shell.scale.setScalar(kitScale)
  housing.add(shell)

  // Armoured rangefinder with recessed dark windows on larger batteries.
  if (bore >= .152) {
    fitting(housing, 'rangefinder', 0, height * 1.035, depth * .24, width * .77, height * .12, depth * .105)
    for (const side of [-1, 1]) {
      fitting(housing, 'sight-head', side * width * .36, height * 1.04, depth * .24, width * .096, height * .16, depth * .138)
      fitting(housing, 'sight-window', side * width * .36, height * 1.05, depth * .17, width * .067, height * .061, depth * .009, slit)
    }
  }
  // Reinforce the bevelled cheeks where the outer cradles extend past the flat face.
  if ((count - 1) * pitch + 5.4 * bore > width * .72) {
    for (const side of [-1, 1]) {
      fitting(housing, 'cheek-armor', side * (count - 1) * pitch / 2, height * .605,
        -depth * .34, bore * 5.75, height * .44, depth * .19).rotation.x = .18
    }
  }
  for (let i = 0; i < count; i++) {
    const x = (i - (count - 1) / 2) * pitch
    // Individual elevation slots and separate roof access plates.
    fitting(housing, 'mantlet', x, height * .61, -depth * .447, bore * 5.4, height * .39, depth * .076).rotation.x = .18
    if (count > 1) fitting(housing, 'service-panel', x, height, -depth * .16, pitch * .63, height * .038, depth * .16)
  }
  return housing
}

/** Use the hull's metre scale for both the dock and battle, independent of grid compression. */
export function metricArmament(id: string, count: number) {
  const energy = energyMount(id, count)
  if (energy) return energy
  if (id.startsWith('weapon.torpedo.')) return torpedoMount(id, count)
  const aa = aaMount(id, count)
  if (aa) return aa
  if (/^weapon\.(gun|boss|secondary)\./.test(id)) return gunBattery(id, count)
}
