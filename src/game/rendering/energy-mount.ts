import * as THREE from 'three'
import { MountParts } from './mount-parts'
import { MODEL_UNITS_PER_METRE } from '../data/ship-dimensions'
import { barrelCount } from './barrel-layout'

// Original game models. Dimensions below are in metres, looking down -Z.
function family(id: string) {
  if (/^weapon\.gun\.(railgun|rail|coil\.small|research\.flash)(\.|$)/.test(id)) return 'rail'
  if (/^weapon\.(gun\.laser|secondary\.research\.laser|aa\.pulse-laser)(\.|$)/.test(id)) return 'laser'
  if (/^weapon\.(gun\.(beam|particle|wave|photon|gravity)|secondary\.neutrino)(\.|$)/.test(id)) return 'beam'
}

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

function accelerator(width: number, rail: boolean) {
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

function opticalDirector(width: number) {
  const base = turntable(width, 3.65)
  const cradle = new THREE.CylinderGeometry(1, 1.08, .44, 8, 1, false, Math.PI / 8)
  base.add(paint, cradle.scale(width / 2, 1, 1.66), 0, .89, 0)
  for (const side of [-1, 1]) {
    const x = side * (width / 2 - .29)
    base.box(ceramic, .56, 1.7, 1.64, x, 1.92, 0)
    base.add(ceramic, new THREE.CylinderGeometry(.82, .82, .56, 20).rotateZ(Math.PI / 2), x, 2.77, 0)
    base.add(steel, new THREE.CylinderGeometry(.47, .47, .22, 16).rotateZ(Math.PI / 2), x + side * .21, 2.77, 0)
    base.add(paint, new THREE.CylinderGeometry(.34, .34, .1, 16).rotateZ(Math.PI / 2), x + side * .32, 2.77, 0)
    for (let j = 0; j < 4; j++) base.box(steel, .08, .066, .94, x + side * .25, 1.44 + j * .16, 0)
  }
  base.add(steel, new THREE.CylinderGeometry(.35, .35, width - .48, 16).rotateZ(Math.PI / 2), 0, 2.77, 0)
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

const templates = new Map<string, THREE.Group>()

export function energyMount(id: string, count: number) {
  const kind = family(id)
  if (!kind) return undefined
  const n = barrelCount('gun', count)
  const optical = kind === 'laser'
  const pitch = optical ? 2.79 : 1.76
  const width = (optical ? 4 : 5.6) + pitch * (n - 1)
  const key = kind + n
  let template = templates.get(key)
  if (!template) {
    const { base, barrel } = optical ? opticalDirector(width) : accelerator(width, kind === 'rail')
    template = new THREE.Group()
    template.name = 'energy-' + kind
    template.add(base.build('gun-turret-housing'))
    const tube = barrel.build('gun-barrel-1')
    for (let i = 0; i < n; i++) {
      const unit = tube.clone()
      unit.name = 'gun-barrel-' + (i + 1)
      unit.position.x = (i - (n - 1) / 2) * pitch
      template.add(unit)
    }
    templates.set(key, template)
  }
  const compact = !id.startsWith('weapon.gun.') || id.endsWith('.small') || id.endsWith('.flash')
  const scale = MODEL_UNITS_PER_METRE * (compact ? .54 : 1)
  const model = new THREE.Group()
  const assembly = template.clone()
  assembly.scale.setScalar(scale)
  model.add(assembly)
  return { model, width: width * scale }
}
