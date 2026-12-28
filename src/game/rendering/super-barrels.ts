import * as THREE from 'three'
import type { MountParts } from './mount-parts'
import type { SpecialVisual } from './special-visuals'
import type { MountFinishes } from './special-barrels'

const powerLine = new THREE.MeshStandardMaterial({ color: 0x45baff, emissive: 0x138aff })
const waveCore = new THREE.MeshStandardMaterial({ color: 0xe3fbff, emissive: 0x65cbff })

// One kit is repeated per bore. Keep cradles and power supplies on the common
// turntable, and the moving assemblies inside the 2.2 m / 4.2 m barrel pitches.
export function addSuperBarrel(base: MountParts, barrel: MountParts, visual: SpecialVisual,
  materials: MountFinishes, width = 5.6) {
  if (visual.family === 'GW') return chamber(base, barrel, visual.index, materials, width)
  const { steel, paint, inset, copper, emitter, ceramic } = materials
  const orbital = visual.family === 'RC' && visual.index === 1
  const heavy = visual.family === 'RC' && visual.index === 2
  const compact = visual.family === 'RG' && visual.index === 1
  const shielded = visual.family === 'RG' && visual.index === 3
  const y = orbital ? 4.17 : 2.18
  const tip = compact ? 9.2 : orbital ? 20.6 : heavy ? 19 : shielded ? 15.4 : 14.35
  const span = tip - 3.6
  const rail = compact ? .29 : heavy ? .64 : .45
  const height = compact ? .58 : heavy ? 1.32 : .91
  const light = visual.family === 'RG' && visual.index === 2 ? powerLine : emitter
  barrel.box(steel, compact ? 1.18 : 1.72, 1.46, 2.74, 0, y, -2.6)
  for (const side of [-1, 1]) {
    const x = side * (rail / 2 + .18)
    const z = -tip + span / 2
    barrel.box(steel, rail, height, span, x, y, z)
    barrel.box(copper, .05, height * .65, span, side * .16, y, z)
    barrel.box(inset, rail + .09, height + .16, .62, x, y, -tip + .44)
    barrel.box(light, rail * .6, .045, span - 1.1, x, y + height / 2, z + .21)
    barrel.box(light, .06, height * .22, span - 1, side * (rail + .18), y, z + .12)
    if (compact) continue
    if (orbital) {
      // Raised U carriage with exposed trunnions and paired elevation pistons.
      const arm = side * (width / 2 - .64)
      base.box(steel, .82, 3.54, 2.4, arm, 2.5, -2.56)
      base.add(paint, new THREE.CylinderGeometry(.98, .98, .9, 16).rotateZ(Math.PI / 2), arm, y, -2.58)
      base.rod(copper, [arm, 1.15, -4.44], [arm, y, -2.58], .24, 12, false)
      base.rod(inset, [arm, y, -2.58], [0, y, -2.58], .46, 12)
    } else {
      const x = side * (width / 2 - .62)
      const z = heavy ? 3 : -2.45
      base.box(steel, 1.18, heavy ? 3.43 : 2.16, 2.53, x, heavy ? 2.46 : 1.85, z)
      for (let i = 0; i < (heavy ? 6 : 3); i++) {
        base.box(light, .78, .12, .1, x, 1.35 + .42 * i, z + (heavy ? 1.27 : -1.27))
      }
    }
  }
  if (shielded) {
    barrel.box(paint, 1.86, 1.52, span - 1.9, 0, y, -3.55 - (span - 1.9) / 2)
    for (const z of [-4, -6.7, -9.4, -12.1, -13.3]) barrel.box(steel, 2.04, 1.68, .24, 0, y, z)
    base.add(steel, new THREE.CylinderGeometry(2.89, 3.05, .47, 32), 0, .25, 0)
    base.box(paint, width * .84, .45, 4.3, 0, 3.75, .18)
    base.add(steel, new THREE.CylinderGeometry(.83, .93, .17, 12), 0, 4.06, .29)
    base.box(inset, 1.22, .57, .94, 0, 4.35, .29)
    base.box(emitter, .84, .16, .07, 0, 4.4, -.19)
  } else if (heavy) {
    base.box(inset, width - 1.2, 2.71, 1.88, 0, 2.19, 3.25)
    for (let i = 0; i < 5; i++) base.box(copper, width - 2.4, .64, .17, 0, 3.69, 2.68 + .32 * i)
    for (let i = 0; i < 9; i++) {
      const z = -4.25 - i * 1.55
      barrel.box(inset, 2.04, 1.93, .72, 0, y, z)
      barrel.box(i % 2 ? copper : ceramic, 2.13, 2, .26, 0, y, z + .11)
      barrel.box(emitter, 2.12, 2, .12, 0, y, z - .19)
    }
  }
}

function chamber(base: MountParts, barrel: MountParts, index: number, materials: MountFinishes, width: number) {
  const { steel, paint, inset, copper, emitter } = materials
  const y = 2.42
  if (index === 1) {
    barrel.add(inset, new THREE.SphereGeometry(1.48, 24, 14), 0, y, -3.76)
    for (const tilt of [-.85, 0, .85]) {
      barrel.add(steel, new THREE.TorusGeometry(1.78, .14, 6, 28).rotateY(tilt), 0, y, -3.76)
      barrel.add(emitter, new THREE.TorusGeometry(1.89, .07, 6, 28).rotateY(tilt), 0, y, -3.76)
    }
    barrel.tube(steel, 1.43, 1.56, 0, y, -5.38, 1)
    barrel.tube(emitter, 1.42, .12, 0, y, -6.18, 1.02)
    barrel.disc(inset, .73, .12, 0, y, -5.83)
    barrel.tube(emitter, .55, .09, 0, y, -5.92, .36)
    return
  }

  const wave = index === 3
  const light = wave ? waveCore : emitter
  const tip = wave ? 12.3 : 8.2
  const radius = wave ? 1.98 : 1.39
  for (const side of [-1, 1]) {
    const x = side * (width / 2 - .5)
    const mid = wave ? -1.25 : -.67
    base.box(steel, .92, 3.41, wave ? 7.6 : 4.4, x, 2.18, mid)
    base.box(paint, .72, .35, wave ? 7.2 : 4, x, 4, mid)
    for (let i = 0; i < (wave ? 8 : 4); i++) {
      const z = .84 - .64 * i
      base.box(inset, .055, 1.81, .34, x + .46 * side, 2.23, z)
      base.box(light, .065, .83, .1, x + .46 * side, 2.53, z)
      base.box(steel, .56, .08, .24, x, 4.18, z)
    }
  }
  if (wave) {
    base.box(inset, width * .95, .61, 10.2, 0, .34, -2.4)
    barrel.disc(steel, 1.84, 5.1, 0, y, -4.66)
    for (let i = 0; i < 6; i++) {
      const a = Math.PI * i / 3
      const x = Math.sin(a) * 1.78, h = y + Math.cos(a) * 1.78
      barrel.rod(paint, [x, h, -2.6], [x, h, -7.48], .22, 8, false)
    }
  } else {
    barrel.add(light, new THREE.SphereGeometry(1.59, 24, 14), 0, y, -3.73)
    for (const z of [-4.24, -3.22]) barrel.tube(copper, 2.78, .29, 0, y, z, 1.68)
  }

  // Progressively recessed annuli form a real cavity around the bright core.
  const count = wave ? 6 : 3
  const step = wave ? .89 : 1.19
  for (let i = 0; i < count; i++) {
    const z = -tip + step * i
    const bore = 2 * (radius - .22 - i * .18)
    barrel.tube(i % 2 ? steel : paint, bore, step, 0, y, z + step * .5, radius - i * .04)
    barrel.tube(light, bore - .16, .12, 0, y, z, radius - i * .04 + .02)
  }
  const core = -tip + step * count
  barrel.disc(inset, radius - .28, .17, 0, y, core)
  barrel.add(light, new THREE.SphereGeometry(.76, 20, 12).scale(1, 1, .48), 0, y, core - .07)
}
