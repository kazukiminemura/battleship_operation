import { starterGun, starterWeapons } from '../data/weapon-catalog'
import { laser, railgun } from '../data/debug-batteries'
import { MODEL_UNITS_PER_METRE } from '../data/ship-dimensions'
import * as THREE from 'three'
import kit from './assets/armament-kit.json'
import { blenderEquipment } from './blender-battleship'
import { barrelPitch } from './barrel-layout'

export { MODEL_UNITS_PER_METRE }
type Model = keyof typeof kit.specs
type Part = keyof typeof kit.parts

const equipmentById: ReadonlyMap<string, Model> = new Map<string, Model>([
  [starterGun.id, 'light'],
  [starterWeapons.gun127.id, 'light'],
  ['weapon.gun.127mm.twin', 'light'],
  ['weapon.gun.127mm.ap', 'light'],
  ['weapon.gun.203mm', 'medium'],
  ['weapon.gun.460mm', 'heavy'],
  [railgun.id, 'heavy'],
  [laser.id, 'heavy'],
  ['weapon.secondary.127mm.twin', 'highAngle'],
  ['weapon.secondary.127mm.bb', 'highAngle'],
  [starterWeapons.torpedo.id, 'launcher'],
  ['weapon.torpedo.610mm.dd', 'launcher'],
  ['weapon.torpedo.610mm.cl', 'launcher'],
  ['weapon.torpedo.610mm.bb', 'launcher'],
])

export function isMetricLauncher(id: string) {
  return equipmentById.get(id) === 'launcher'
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

/** Use the hull's metre scale for both the dock and battle, independent of grid compression. */
export function metricArmament(id: string, count: number) {
  const key = equipmentById.get(id)
  if (!key) return undefined
  const spec = kit.specs[key]
  const model = new THREE.Group()
  const assembly = new THREE.Group()
  assembly.name = `blender-${key}`
  assembly.scale.setScalar(MODEL_UNITS_PER_METRE)
  model.add(assembly)
  const housing = component(key === 'launcher' ? 'launcher' : `${key}Housing`)
  housing.name = key === 'launcher' ? 'torpedo-platform' : 'gun-turret-housing'
  // Custom four-tube racks need a wider saddle without stretching the bores.
  if (key === 'launcher') housing.scale.x = 1 + (count - 3) * spec.pitch / spec.width
  // Both starter guns have a barrel length of 30 calibres.
  const bore = id === starterGun.id ? .100 : id === starterWeapons.gun127.id ? .127 : undefined
  const scale = (bore ?? (id === starterWeapons.torpedo.id ? .533 : spec.caliber)) / spec.caliber
  if (bore) housing.scale.set(scale, scale, 30 * bore / spec.overall)
  if (id === starterWeapons.torpedo.id) housing.scale.multiplyScalar(scale)
  assembly.add(housing)
  const pitch = barrelPitch(count, spec.width, spec.pitch)
  for (let i = 0; i < count; i++) {
    const tube = component(key === 'launcher' ? 'launcherTube' : `${key}Barrel`)
    tube.name = `${key === 'launcher' ? 'torpedo-tube' : 'gun-barrel'}-${i + 1}`
    if (bore) tube.scale.copy(housing.scale)
    if (id === starterWeapons.torpedo.id) tube.scale.setScalar(scale)
    // The breech spans up to 5.51 calibres. Keep the muzzle on its vertical axis.
    if (count > 4) tube.scale.x = scale * Math.min(1, pitch / (5.6 * spec.caliber))
    tube.position.x = (i - (count - 1) / 2) * pitch * scale
    assembly.add(tube)
  }
  return { model, width: spec.width * scale * MODEL_UNITS_PER_METRE }
}
