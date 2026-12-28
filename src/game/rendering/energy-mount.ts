import { forwardBattery } from '../data/weapon-branches'
import { impactFamily } from './attack-style'
import { addSpecialBarrel } from './special-barrels'
import { addSuperBarrel } from './super-barrels'
import { specialVisual, type SpecialVisual } from './special-visuals'
import * as THREE from 'three'
import { MountParts } from './mount-parts'
import { MODEL_UNITS_PER_METRE } from '../data/ship-dimensions'
import { barrelCount } from './barrel-layout'

// Original game models. Dimensions below are in metres, looking down -Z.
const paint = new THREE.MeshStandardMaterial({ color: 0x899698, roughness: .63, metalness: .26 })
const ceramic = new THREE.MeshStandardMaterial({ color: 0xb9c6c8, roughness: .58, metalness: .2 })
const steel = new THREE.MeshStandardMaterial({ color: 0x475258, roughness: .47, metalness: .45 })
const inset = new THREE.MeshStandardMaterial({ color: 0x1c272d, roughness: .65 })
const copper = new THREE.MeshStandardMaterial({ color: 0xb87043, roughness: .42, metalness: .54 })
const lens = new THREE.MeshStandardMaterial({ color: 0x146a89, emissive: 0x062e42, roughness: .12, metalness: .3 })
const sensor = new THREE.MeshStandardMaterial({ color: 0xad7032, emissive: 0x492c09, roughness: .16 })

function turntable(width: number, depth: number) {
  const base = new MountParts()
  const radius = Math.min(width, depth) * .46
  base.add(steel, new THREE.CylinderGeometry(radius, radius * 1.06, .34, 32), 0, .17, 0)
  base.add(inset, new THREE.CylinderGeometry(radius * .94, radius * .94, .17, 32), 0, .42, 0)
  base.add(paint, new THREE.CylinderGeometry(radius, radius, .2, 32), 0, .6, 0)
  return base
}

function powerCabinet(width: number) {
  const base = turntable(width, 6)
  // Tapered armoured power cabinet, side access panels and cooling louvers.
  const casing = new THREE.CylinderGeometry(1.08, 1.3, 2.84, 8, 1, false, Math.PI / 8)
  casing.scale(width / 2.41, 1, 2.62)
  base.add(paint, casing, 0, 2.09, .12)
  base.box(steel, width * .59, .1, 2.1, 0, 3.54, .69)
  for (const side of [-1, 1]) {
    const x = side * width * .46
    base.box(steel, .18, 1.42, 2.04, x, 2.1, .26)
    for (let j = 0; j < 5; j++) base.box(inset, .22, .08, 1.67, x, 1.68 + j * .21, .26)
    base.box(paint, width * .24, .18, 1.83, side * width * .144, 3.65, .69)
  }
  base.box(steel, 1.28, .46, .84, 0, 3.73, -.99)
  base.box(inset, 1.08, .28, .12, 0, 3.73, -1.44)
  base.disc(lens, .11, .06, -.25, 3.73, -1.52)
  base.disc(sensor, .09, .06, .24, 3.73, -1.52)
  return base
}

function accelerator(width: number, rail: boolean) {
  const base = powerCabinet(width)
  const barrel = new MountParts()
  barrel.box(steel, 1.49, 1.7, 2.65, 0, 2.18, -2.58)
  if (rail) {
    // A paired insulated rail pack belongs to one projectile channel.
    for (const side of [-1, 1]) {
      barrel.box(steel, .43, .94, 10.8, side * .36, 2.18, -8.96)
      barrel.box(paint, .26, .68, 9.8, side * .52, 2.18, -8.9)
      barrel.box(copper, .055, .4, 10.78, side * .14, 2.18, -8.96)
      barrel.box(inset, .54, 1.03, .53, side * .38, 2.18, -14.02)
    }
    for (const z of [-4.1, -4.58, -5.06, -7.7, -10.42, -13.4]) {
      barrel.box(inset, 1.38, 1.1, .21, 0, 2.18, z)
      barrel.box(paint, 1.42, 1.14, .12, 0, 2.18, z)
    }
  } else {
    barrel.disc(inset, .58, 4.86, 0, 2.18, -6.22)
    for (let i = 0; i < 6; i++) {
      barrel.disc(copper, .69, .26, 0, 2.18, -4.3 - i * .72)
      barrel.disc(paint, .77, .31, 0, 2.18, -4.59 - i * .72)
    }
    barrel.disc(steel, .7, .56, 0, 2.18, -8.68)
    barrel.disc(inset, .55, .08, 0, 2.18, -8.99)
    barrel.disc(lens, .38, .06, 0, 2.18, -9.05)
  }
  return { base, barrel }
}

// All trunnions share the local X axis, perpendicular to the barrel.
function trunnion(radius: number, length: number, segments = 16) {
  return new THREE.CylinderGeometry(radius, radius, length, segments).rotateZ(Math.PI / 2)
}

function opticalCradle(width: number) {
  const base = turntable(width, 3.65)
  const cradle = new THREE.CylinderGeometry(1, 1.08, .44, 8, 1, false, Math.PI / 8)
  base.add(paint, cradle.scale(width / 2, 1, 1.66), 0, .89, 0)
  for (const side of [-1, 1]) {
    const x = side * (width / 2 - .29)
    base.box(ceramic, .56, 1.7, 1.64, x, 1.92, 0)
    base.add(ceramic, trunnion(.82, .56, 20), x, 2.77, 0)
    base.add(steel, trunnion(.47, .22), x + side * .21, 2.77, 0)
    base.add(paint, trunnion(.34, .1), x + side * .32, 2.77, 0)
    for (let j = 0; j < 4; j++) base.box(steel, .08, .066, .94, x + side * .25, 1.44 + j * .16, 0)
  }
  base.add(steel, trunnion(.35, width - .48), 0, 2.77, 0)
  return base
}

function opticalDirector(width: number) {
  const base = opticalCradle(width)
  const barrel = new MountParts()
  barrel.add(ceramic, new THREE.SphereGeometry(1.34, 24, 16), 0, 2.77, 0)
  barrel.disc(steel, 1.06, .67, 0, 2.77, -1.1)
  barrel.disc(inset, .96, .14, 0, 2.77, -1.48)
  barrel.disc(ceramic, .78, .13, 0, 2.77, -1.6)
  barrel.disc(inset, .69, .08, 0, 2.77, -1.69)
  barrel.disc(lens, .6, .05, 0, 2.77, -1.75)
  barrel.add(lens, new THREE.SphereGeometry(.54, 20, 12).scale(1, 1, .17), 0, 2.77, -1.76)
  // Separate rangefinder and tracking windows sit above the beam director.
  barrel.box(steel, 1.06, .44, .92, 0, 3.87, -.98)
  barrel.disc(sensor, .16, .09, -.24, 3.87, -1.46)
  barrel.disc(lens, .13, .09, .24, 3.87, -1.46)
  return { base, barrel }
}

function emitterFor({ color }: SpecialVisual) {
  return new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: .6, metalness: .3 })
}

function pulseDirector(width: number, style: SpecialVisual) {
  const base = turntable(width, 3.65)
  const barrel = new MountParts()
  const emitter = emitterFor(style)
  const aa = style.family === 'LA'
  for (const side of [-1, 1]) {
    const x = side * (width / 2 - .67)
    base.add(steel, new THREE.BoxGeometry(.38, 2.15, 1.44).rotateX(.15), x, 1.67, 0)
    base.add(paint, trunnion(.58, .61), x, 2.52, 0)
    base.add(copper, trunnion(.35, .08), x + side * .33, 2.52, 0)
    barrel.box(steel, .1, .65, 1.28, side * .92, 2.97, .16)
    for (let j = 0; j < 4; j++) barrel.box(inset, .12, .07, 1, side * .93, 2.75 + .13 * j, .16)
  }
  base.add(steel, trunnion(.32, width - .98), 0, 2.52, 0)
  const shroud = new THREE.CylinderGeometry(1.04, 1.04, 1.76, 8, 1, false, Math.PI / 8)
  barrel.add(aa ? ceramic : paint, shroud.rotateZ(Math.PI / 2).scale(1, 1, 1.42), 0, 2.88, 0)
  barrel.box(inset, .75, .12, .78, 0, 3.87, 0)
  barrel.box(emitter, .48, .06, .16, 0, 3.94, -.18)
  const bore = aa ? .5 : .26
  barrel.disc(steel, bore, 1.86, 0, 2.88, -2.18)
  for (let i = 0; i < 3; i++) barrel.disc(paint, bore + .11, .1, 0, 2.88, -1.54 - i * .19)
  barrel.tube(inset, bore * 1.68, .28, 0, 2.88, -3.18, bore + .03)
  barrel.disc(emitter, bore * .78, .04, 0, 2.88, -3.14)
  return { base, barrel }
}

function armouredLaser(width: number, style: SpecialVisual) {
  const base = powerCabinet(width)
  const barrel = new MountParts()
  const emitter = emitterFor(style)
  const band = style.family === 'LB'
  const amplified = !band && style.index === 3
  const length = band ? 6.5 + style.index * .76 : amplified ? 10 : 7.5
  const tip = -2.64 - length
  const mid = -2.64 - length / 2
  barrel.box(inset, 1.48, 1.36, length + .7, 0, 2.19, mid + .35)
  barrel.box(steel, 1.66, 1.55, 1.8, 0, 2.19, -3.45)
  for (const side of [-1, 1]) {
    barrel.box(paint, .22, 1.18, length * .57, side * .79, 2.19, mid)
    barrel.box(emitter, .06, .1, length * .48, side * .91, 2, mid)
    base.box(steel, .75, 1.3, 2.6, side * width * .39, 1.64, -2.23)
    base.box(emitter, .45, .25, .07, side * width * .39, 2, -3.55)
  }
  for (let i = 0; i < (amplified ? 12 : style.tier + 2); i++) {
    const z = -4.64 - i * (amplified ? .26 : .55)
    barrel.box(amplified ? steel : emitter, 1.51, amplified ? .54 : .09, .14, 0, 2.91, z)
  }
  barrel.box(paint, 1.6, 1.52, 1.21, 0, 2.19, tip + .52)
  barrel.box(inset, 1.3, 1.23, .1, 0, 2.19, tip - .11)
  if (band) {
    for (const y of [1.82, 2.19, 2.56]) barrel.disc(emitter, .15, .1, 0, y, tip - .17)
  } else barrel.box(emitter, .79, .85, .04, 0, 2.19, tip - .17)
  return { base, barrel }
}

function ringDirector(width: number, style: SpecialVisual) {
  const kit = opticalDirector(width)
  const { barrel } = kit
  const emitter = emitterFor(style)
  for (let i = 0; i < style.tier; i++) {
    const z = -1.79 - i * .28
    barrel.tube(steel, 1.25, .3, 0, 2.77, z, .81)
    barrel.tube(emitter, 1.25, .09, 0, 2.77, z - .09, .84)
  }
  const z = -1.67 - style.tier * .28
  for (let i = 0; i < style.tier; i++) {
    const radius = 1.3 - i * .19
    const dz = z - i * .16
    barrel.tube(copper, 2 * radius - .22, .19, 0, 2.77, dz, radius)
    barrel.tube(emitter, 2 * radius - .17, .08, 0, 2.77, dz - .12, radius)
  }
  for (const side of [-1, 1]) barrel.box(steel, .21, .3, -z - 1, side * 1.07, 2.77, (z - 1) / 2)
  return kit
}

// Fittings share the barrel batch, so each optical element follows elevation.
function buildKit(width: number, kind: string, style?: SpecialVisual) {
  if (!style) return kind === 'laser' ? opticalDirector(width) : accelerator(width, kind === 'rail')
  if (style.impact === 'pulse') return pulseDirector(width, style)
  if (style.family === 'LP' || style.family === 'LB') return armouredLaser(width, style)
  if (style.family === 'LR') return ringDirector(width, style)
  const base = style.family === 'EX' ? opticalCradle(width) : powerCabinet(width)
  const barrel = new MountParts()
  const materials = { steel, paint, inset, ceramic, copper, emitter: emitterFor(style) }
  if (style.impact === 'rail' || style.family === 'GW') addSuperBarrel(base, barrel, style, materials, width)
  else addSpecialBarrel(barrel, style, materials)
  return { base, barrel }
}

// Fit each kit once in metres. Keep the wave cannon's circular aperture round.
function fitForwardBattery(template: THREE.Group, width: number, visual: SpecialVisual) {
  const bounds = new THREE.Box3().setFromObject(template, true).getSize(new THREE.Vector3())
  if (visual.impact === 'wave') {
    template.scale.set(34 / width, 34 / width, 90 / bounds.z)
    return
  }
  // The reference 80 cm gun has a 21 m race, 11 m height and 55 m overall length.
  const ratio = 21 * (.9 + .03 * visual.tier + .005 * visual.index) / width
  template.scale.set(ratio, Math.min(ratio, 11 / bounds.y), Math.min(ratio * 1.25, 55 / bounds.z))
}

const templates = new Map<string, THREE.Group>()

export function energyMount(id: string, count: number, clearance = false) {
  const impact = impactFamily(id)
  if (!impact) return undefined
  const optical = impact === 'pulse' || impact === 'laser'
  const kind = optical ? 'laser' : impact === 'rail' ? 'rail' : 'beam'
  // Clearance and the firing model keep the original neutral kit and channel count.
  const visual = clearance ? undefined : specialVisual(id)
  const large = visual && forwardBattery(id)
  const twin = visual?.family === 'LB' || (visual?.family === 'LA' && visual.index === 2)
  const n = barrelCount('gun', twin ? Math.max(2, count) : count)
  const heavy = visual?.family === 'LB' || (visual?.family === 'LP' && visual.index > 1)
  const pitch = optical ? 2.79 : visual?.family === 'GW' ? 4.2 : visual?.impact === 'rail' ? 2.2 : 1.76
  const width = (heavy ? 6 : optical ? 4 : 5.6) + pitch * (n - 1)
  const key = (visual ? id : kind) + '/' + n
  let template = templates.get(key)
  if (!template) {
    const { base, barrel } = buildKit(width, kind, visual)
    template = new THREE.Group()
    template.name = 'energy-' + kind
    template.add(base.build('gun-turret-housing'))
    const tube = barrel.build('gun-barrel-1')
    for (let i = 0; i < n; i++) {
      const unit = i === 0 ? tube : tube.clone()
      unit.name = 'gun-barrel-' + (i + 1)
      unit.position.x = (i - (n - 1) / 2) * pitch
      template.add(unit)
    }
    if (large) fitForwardBattery(template, width, visual)
    templates.set(key, template)
  }
  const compact = !id.startsWith('weapon.gun.') || id.endsWith('.small') || id.endsWith('.flash')
  const size = visual ? .82 + .09 * visual.tier + .025 * visual.index + (impact === 'wave' ? .16 : 0) : 1
  const scale = MODEL_UNITS_PER_METRE * (large ? 1 : (compact ? .54 : 1) * size)
  const model = new THREE.Group()
  const assembly = template.clone()
  assembly.scale.multiplyScalar(scale)
  if (visual) model.userData.researchSize = size
  model.add(assembly)
  return { model, width: width * assembly.scale.x }
}
