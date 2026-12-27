import * as THREE from 'three'
import { MODEL_UNITS_PER_METRE } from '../data/ship-dimensions'
import { armament as kit } from './ship-models'
import { barrelCount } from './barrel-layout'
import { blenderEquipment } from './blender-battleship'
import { MountParts } from './mount-parts'

const spec = kit.specs.launcher
const paint = new THREE.MeshStandardMaterial({ color: 0x899698, roughness: .64, metalness: .28 })
const steel = new THREE.MeshStandardMaterial({ color: 0x465257, roughness: .5, metalness: .45 })
const inset = new THREE.MeshStandardMaterial({ color: 0x202a30, roughness: .68 })
const platforms = new Map<string, THREE.Group>()
let tube: THREE.Group | undefined

export function torpedoBore(id: string): number | undefined {
  const mm = /^weapon\.torpedo\.(\d+)mm\./.exec(id)
  if (mm) return Number(mm[1]) || undefined
  // Unmarked rounds use the same nominal diameter as the projectile art.
  if (/^weapon\.torpedo\.(asw\.(guided|advanced)|supersonic|photon|special|quantum)$/.test(id)) return 610
}

function tubeX(i: number, count: number) {
  return (i - (count - 1) / 2) * spec.pitch
}

// In metres at the kit's 61 cm scale. The open mounting leaves the
// trainer's wheels exposed. Wider banks can carry a protected station.
function platform(width: number, count: number, bore: number) {
  const shield = bore >= 610 && count >= 3 ? 'angular' : count >= 4 ? 'round' : 'open'
  const key = shield + count
  const cached = platforms.get(key)
  if (cached) return cached.clone()

  const p = new MountParts()
  const radius = Math.min(1.34, width * .43)
  p.add(steel, new THREE.CylinderGeometry(radius * .87, radius, .32, 24), 0, .16, 0)
  p.add(inset, new THREE.CylinderGeometry(radius * .8, radius * .8, .1, 24), 0, .37, 0)
  p.box(paint, width, .14, 6.95, 0, .48, 0)
  for (const z of [-3.2, -1.2, 1.2, 3.2]) p.box(steel, width, .19, .21, 0, .61, z)
  for (const side of [-1, 1]) {
    const x = side * (width / 2 - .055)
    p.box(steel, .1, .15, 6.95, x, .62, 0)
    for (const z of [-3.2, -1.2, 1.2, 3.2]) p.box(paint, .052, .8, .055, x, 1.08, z)
    p.box(paint, .055, .055, 6.47, x, 1.48, 0)
  }
  for (let i = 0; i < count; i++) {
    const x = tubeX(i, count)
    p.box(steel, .14, .14, .35, x, 1.39, 2.94)
    p.disc(paint, .046, 1.7, x, 1.416, 2.24)
  }

  if (shield === 'angular') {
    // Faceted spray shield and offset lookout inspired by the Type 92.
    const hood = new THREE.CylinderGeometry(.87, 1, .58, 8, 1, false, Math.PI / 8)
    p.add(paint, hood.scale(width * .53, 1, 1.73), 0, 1.64, .1)
    const x = width * .21
    p.box(steel, .88, .19, .97, x, 2, .06)
    p.box(inset, .82, .12, .91, x, 2.15, .06)
    p.box(paint, .93, .08, 1, x, 2.24, .06)
    for (const z of [-.42, .42]) p.box(steel, width * .3, .04, .69, -x, 1.94, z)
  } else if (shield === 'round') {
    // US 21-inch banks with a cylindrical trainer's shield.
    p.add(paint, new THREE.CylinderGeometry(.91, .96, .67, 24), 0, 1.68, 0)
    p.add(inset, new THREE.CylinderGeometry(.88, .88, .13, 24), 0, 2.08, 0)
    p.add(paint, new THREE.CylinderGeometry(.86, .95, .1, 24), 0, 2.19, 0)
    p.add(steel, new THREE.CylinderGeometry(.36, .36, .05, 16), 0, 2.255, .2)
  } else {
    p.box(paint, .65, .4, .92, 0, 1.5, .12)
    for (const side of [-1, 1]) {
      p.disc(steel, .18, .78, side * .45, 1.54, .13)
      p.add(steel, new THREE.TorusGeometry(.2, .035, 6, 16), side * .45, 1.54, -.32)
      p.box(paint, .43, .04, .05, side * .45, 1.54, -.32)
    }
  }
  const template = p.build('torpedo-platform')
  platforms.set(key, template)
  return template.clone()
}

export function torpedoMount(id: string, count: number) {
  const bore = torpedoBore(id)
  if (!bore) return
  const n = barrelCount('torpedo', Number.isFinite(count) ? count : 1)
  const scale = bore / (spec.caliber * 1000)
  const width = n === 1 ? 1.46 : n === 2 ? 2.5 : spec.width + (n - 3) * spec.pitch
  const model = new THREE.Group()
  const assembly = new THREE.Group()
  assembly.name = 'blender-launcher'
  assembly.scale.setScalar(MODEL_UNITS_PER_METRE)
  model.add(assembly)
  const base = platform(width, n, bore)
  base.scale.setScalar(scale)
  assembly.add(base)
  tube ??= blenderEquipment('launcherTube', kit.parts.launcherTube)
  for (let i = 0; i < n; i++) {
    const pipe = tube.clone()
    pipe.name = 'torpedo-tube-' + (i + 1)
    pipe.scale.setScalar(scale)
    pipe.position.x = tubeX(i, n) * scale
    assembly.add(pipe)
  }
  return { model, width: width * scale * MODEL_UNITS_PER_METRE }
}
