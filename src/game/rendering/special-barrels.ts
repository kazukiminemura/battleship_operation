import * as THREE from 'three'
import type { MountParts } from './mount-parts'
import type { SpecialVisual } from './special-visuals'

export type MountFinishes = Record<'steel' | 'paint' | 'inset' | 'ceramic' | 'copper' | 'emitter', THREE.Material>

// Local muzzle axis is -Z. Leave room for adjacent channels on multi-mounts.
export function addSpecialBarrel(b: MountParts, visual: SpecialVisual, finishes: MountFinishes) {
  const { family, index: n } = visual
  const { steel, paint, inset, ceramic, copper, emitter } = finishes
  if (family === 'EX') {
    const h = 2.77
    b.box(paint, 2.28, 1.92, 2.55, 0, h, 0)
    b.box(steel, 2.34, .18, 2.18, 0, h + .96, 0)
    b.box(inset, 2.06, 1.72, .17, 0, h, -1.33)
    if (n < 3) {
      const d = n === 1 ? 1.3 : 4.6
      b.box(steel, 1.58, 1.18, d, 0, h, -1.4 - d / 2)
      b.box(inset, 1.54, 1.09, .18, 0, h, -1.45 - d)
      b.box(emitter, 1.14, .4, .06, 0, h, -1.56 - d)
      for (const side of [-1, 1]) {
        b.box(ceramic, .25, 1.24, d * .91, side * .88, h, -1.4 - d / 2)
        for (let i = 0; i < n * 4; i++) {
          b.box(inset, .08, .83, .12, side * 1.02, h, -1.6 - i * d / (n * 4.5))
        }
      }
    } else {
      for (let i = 0; i < 3; i++) {
        const a = i * Math.PI * 2 / 3
        const x = .64 * Math.sin(a), y = h + .64 * Math.cos(a)
        const r = n === 3 ? .18 : .39
        b.disc(steel, r, 5, x, y, -3.88)
        for (let k = 0; k < 4; k++) b.disc(paint, r + .065, .22, x, y, -2 - k * 1.28)
        b.disc(inset, r, .12, x, y, -6.42)
        b.disc(emitter, r * .67, .06, x, y, -6.49)
      }
      if (n === 3) for (let i = 0; i < 5; i++) {
        b.tube(i % 2 ? copper : emitter, 1.52, .13, 0, h, -1.64 - i * .69, 1.2 - i * .07)
      }
    }
    return
  }

  const y = 2.18
  b.box(steel, 1.52, 1.64, 2.6, 0, y, -2.54)
  const collar = (z: number, r: number) => {
    b.disc(paint, r, .36, 0, y, z)
    b.disc(emitter, r + .015, .08, 0, y, z)
  }
  if (family === 'CP') {
    const length = 4.9 + n * .83
    b.disc(inset, .34 + n * .045, length, 0, y, -3.7 - length / 2)
    for (let i = 0; i < n + 1; i++) collar(-4.12 - i * (length - 1) / n, .57 + n * .055)
    for (const side of [-1, 1]) {
      b.box(steel, .14, .36, length, side * .65, y, -3.69 - length / 2)
      b.box(emitter, .06, .1, length * .94, side * .73, y, -3.69 - length / 2)
      if (n >= 3) b.box(ceramic, .32, .61, 2.5, side * .54, y + .43, -5.01)
      if (n >= 4) b.disc(copper, .19, 3.5, side * .5, y + .82, -4.5)
    }
    b.disc(emitter, .31 + n * .044, .12, 0, y, -3.74 - length)
  } else if (family === 'PL') {
    const d = 2.7 + n * .65
    b.disc(steel, .49, d, 0, y, -3.6 - d / 2)
    b.add(emitter, new THREE.SphereGeometry(.83, 20, 12), 0, y, -4.8)
    for (const side of [-1, 1]) {
      b.box(ceramic, .86, .25, 2.9, 0, y + side * .81, -4.51)
      b.disc(paint, .14, 2.38, side * .7, y, -4.7)
    }
    for (let i = 0; i < n; i++) collar(-5.78 - i * .5, .68 + i * .05)
    const z = -3.6 - d
    b.add(paint, new THREE.CylinderGeometry(.82, .5, 1.22, 20, 1, true).rotateX(-Math.PI / 2), 0, y, z + .55)
    b.tube(inset, 1.27, .34, 0, y, z, .86)
    b.disc(emitter, .62, .08, 0, y, z + .07)
  } else if (n === 4) {
    b.add(inset, new THREE.SphereGeometry(.85, 24, 16).scale(1, 1.34, 1.56), 0, y, -4.82)
    for (let i = 0; i < 5; i++) {
      const ring = new THREE.TorusGeometry(.76, .075, 8, 24).scale(1, 1.43, 1)
      b.add(i % 2 ? emitter : steel, ring, 0, y, -4.52 - i * .39)
    }
    b.disc(steel, .75, .85, 0, y, -6.23)
    b.disc(emitter, .65, .09, 0, y, -6.69)
    b.disc(inset, .42, .1, 0, y, -6.77)
  } else if (n === 1) {
    b.disc(inset, .54, 5.1, 0, y, -6.22)
    for (let i = 0; i < 8; i++) collar(-4.23 - i * .58, .66)
    b.disc(emitter, .28, .1, 0, y, -8.78)
  } else {
    const d = 5.15 + n
    b.box(inset, 1.42, 1.03, d, 0, y, -3.66 - d / 2)
    for (const side of [-1, 1]) {
      b.box(paint, 1.54, .26, d, 0, y + side * .58, -3.66 - d / 2)
      b.box(copper, .13, .31, d, side * .76, y, -3.66 - d / 2)
      if (n === 3) for (let i = 0; i < 5; i++) {
        b.box(steel, 1.7, .4, .61, 0, y + side * .86, -4.14 - i * 1.14)
      }
    }
    for (let i = 0; i < n - 1; i++) b.box(emitter, 1.19, .22, .08, 0, y + i * .43 - (n - 2) * .215, -3.7 - d)
  }
}
