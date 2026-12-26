import * as THREE from 'three'
import { MODEL_UNITS_PER_METRE } from '../data/ship-dimensions'
import { MountParts } from './mount-parts'

// Open-backed pedestal gun. The breech, loading tray, recoil cylinders and
// trunnions remain visible from behind the splinter shield. Local forward is -Z.
const paint = new THREE.MeshStandardMaterial({ color: 0x899597, roughness: .72, metalness: .24 })
const steel = new THREE.MeshStandardMaterial({ color: 0x485459, roughness: .56, metalness: .42 })
const dark = new THREE.MeshStandardMaterial({ color: 0x1d2629, roughness: .7 })
const brass = new THREE.MeshStandardMaterial({ color: 0xaf8958, roughness: .57, metalness: .54 })
const templates = new Map<string, THREE.Group>()

function openBattery(bore: number, length: number, count: number, width: number, pitch: number) {
  const body = new MountParts()
  const radius = Math.min(width * .45, 1.26)
  body.add(steel, new THREE.CylinderGeometry(radius, radius, .14, 32), 0, .07, 0)
  body.add(paint, new THREE.CylinderGeometry(.46, .62, .58, 20), 0, .43, 0)
  body.box(steel, width * .88, .18, 1.48, 0, .77, .06)
  const face = -.7
  body.box(paint, width, .56, .09, 0, .95, face)
  for (let i = 0; i <= count; i++) {
    const left = i === 0 ? -width / 2 : (i - (count + 1) / 2) * pitch + bore * 2.7
    const right = i === count ? width / 2 : (i - (count - 1) / 2) * pitch - bore * 2.7
    body.add(paint, new THREE.BoxGeometry(right - left, .88, .09).rotateX(.16), (left + right) / 2, 1.65, face + .07)
  }
  for (const side of [-1, 1]) {
    const x = side * (width / 2 - .08)
    body.add(paint, new THREE.BoxGeometry(.08, 1.18, .89).rotateY(-side * .22), x, 1.31, -.27)
    body.box(steel, .24, .78, .56, x * .65, 1.19, 0)
    body.add(paint, new THREE.CylinderGeometry(.23, .23, .19, 20).rotateZ(Math.PI / 2), x * .74, 1.48, 0)
    body.box(dark, .39, .085, .38, x * .72, .94, .69)
    body.box(steel, .085, .26, .085, x * .72, .86, .69)
    body.add(brass, new THREE.TorusGeometry(.17, .023, 6, 16).rotateY(Math.PI / 2), x * .84, 1.24, .32)
    body.add(steel, new THREE.CylinderGeometry(.036, .036, .3, 8).rotateZ(Math.PI / 2), x * .74, 1.24, .32)
  }
  const assembly = new THREE.Group()
  assembly.name = 'open-secondary'
  const gun = new MountParts()
  const tip = .765 - length
  gun.tube(paint, bore, length, 0, 1.49, .765 - length / 2, bore * .88)
  gun.disc(dark, bore * .51, .025, 0, 1.49, tip + .27)
  gun.disc(steel, bore * 1.29, 1.34, 0, 1.49, -.53)
  gun.disc(paint, bore * .85, 1.57, 0, 1.72, -.15)
  gun.box(steel, .29, .32, .71, 0, 1.48, .39)
  gun.box(dark, .18, .16, .03, 0, 1.49, .75)
  for (let i = 0; i < count; i++) body.box(paint, .26, .05, .44, (i - (count - 1) / 2) * pitch, 1.34, .89)
  assembly.add(body.build('gun-turret-housing'))
  const tube = gun.build('gun-barrel-1')
  for (let i = 0; i < count; i++) {
    const barrel = tube.clone()
    barrel.name = 'gun-barrel-' + (i + 1)
    barrel.position.x = (i - (count - 1) / 2) * pitch
    assembly.add(barrel)
  }
  assembly.scale.setScalar(MODEL_UNITS_PER_METRE)
  return assembly
}

export function openSecondary(bore: number, length: number, count: number) {
  const pitch = bore * 8
  const width = 1.45 + bore * 9 + pitch * (count - 1)
  const key = [bore, length, count].join('/')
  let assembly = templates.get(key)
  if (!assembly) {
    assembly = openBattery(bore, length, count, width, pitch)
    templates.set(key, assembly)
  }
  const model = new THREE.Group()
  model.add(assembly.clone())
  return { model, width: Math.min(width, 2.52) * MODEL_UNITS_PER_METRE }
}
