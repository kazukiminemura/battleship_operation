import { BoxGeometry, CylinderGeometry, MeshStandardMaterial, SphereGeometry } from 'three'
import { engineSeries, type EngineType } from '../data/propulsion'
import { MountParts } from './mount-parts'
import { MATERIALS } from './weapon-model'

const steel = new MeshStandardMaterial({ color: 0xa9b6b9, metalness: .42, roughness: .48 })
const brass = new MeshStandardMaterial({ color: 0xd48b42, metalness: .48, roughness: .45 })
const casing = new MeshStandardMaterial({ color: 0x35716e, roughness: .56 })

// Illustrative internal machinery for research only. Vary the fittings by model order.
export function enginePreview(kind: EngineType, id: string) {
  const series = engineSeries.find(s => s.key === kind)!
  const index = series.models.findIndex(m => m.partId === id)
  const p = new MountParts()
  const { armor, dark, metal } = MATERIALS
  const ribs = 3 + index
  p.box(armor, 1.96, .16, 3.2, 0, .08, 0)
  for (const side of [-1, 1]) {
    p.box(metal, .2, .12, 3.2, side * .81, .22, 0)
    for (let i = 0; i < 5; i++) {
      p.add(steel, new CylinderGeometry(.055, .055, .05, 6), side * .81, .3, i * .72 - 1.44)
    }
  }

  if (kind === 'boiler') {
    p.box(metal, 1.36, 1.22, 2.56, 0, .88, 0)
    p.disc(steel, .43, 2.66, 0, 1.59, 0)
    p.disc(armor, .34, .1, 0, 1.59, -1.35)
    for (const side of [-1, 1]) {
      p.disc(armor, .31, .16, side * .34, .8, -1.33)
      p.disc(brass, .23, .18, side * .34, .8, -1.35)
      p.disc(dark, .16, .2, side * .34, .8, -1.37)
      p.disc(steel, .15, 2.52, side * .73, .47, 0)
      for (let i = 0; i < ribs; i++) {
        const z = 2.16 * (i / (ribs - 1) - .5)
        p.rod(brass, [side * .76, .47, z], [side * .76, 1.46, z], .065, 12)
        p.rod(brass, [side * .76, 1.43, z], [side * .27, 1.76, z], .067, 12)
      }
    }
  } else if (kind === 'nuclear') {
    p.add(metal, new CylinderGeometry(.77, .77, 1.55, 32), 0, 1, 0)
    p.add(steel, new SphereGeometry(.74, 32, 16), 0, 1.67, 0)
    for (const y of [.4, 1.64, 1.8]) {
      p.add(armor, new CylinderGeometry(.85, .85, .11, 32), 0, y, 0)
    }
    for (let i = 0; i < ribs * 4; i++) {
      const a = i * Math.PI / (ribs * 2)
      p.add(brass, new CylinderGeometry(.04, .04, .32, 6), .79 * Math.cos(a), 1.74, .79 * Math.sin(a))
    }
    for (const side of [-1, 1]) {
      const z = side * 1.14
      p.add(casing, new CylinderGeometry(.32, .32, 1.08, 24), 0, .8, z)
      p.add(steel, new CylinderGeometry(.34, .34, .12, 24), 0, 1.36, z)
      p.rod(brass, [0, 1.42, z], [0, 1.98, z], .1, 16, false)
      p.rod(brass, [0, 1.94, z], [0, 1.94, 0], .1, 16)
    }
  } else {
    const gas = kind === 'gas'
    for (const z of [-.94, .94]) p.box(metal, 1.42, .56, .32, 0, .51, z)
    p.add(casing, new CylinderGeometry(.77, .49, 2.44, 32).rotateX(gas ? -Math.PI / 2 : Math.PI / 2), 0, 1, 0)
    for (let i = 0; i < ribs; i++) {
      const t = i / (ribs - 1)
      p.disc(steel, .54 + .28 * (gas ? 1 - t : t), .075, 0, 1, 2.36 * (t - .5))
    }
    if (gas) {
      p.disc(armor, .82, .23, 0, 1, -1.33)
      p.disc(dark, .72, .06, 0, 1, -1.46)
      for (let i = 0; i < 16; i++) {
        const a = i * Math.PI / 8
        p.add(steel, new BoxGeometry(.13, .49, .045).rotateY(.6).translate(0, .43, 0).rotateZ(a), 0, 1, -1.52)
      }
      p.disc(brass, .2, .19, 0, 1, -1.54)
      p.disc(metal, .53, .32, 0, 1, 1.36)
    } else {
      p.box(armor, 1.65, .1, 2.5, 0, 1, 0)
      p.disc(metal, .38, .24, 0, 1, -1.34)
      p.disc(brass, .19, .48, 0, 1, -1.54)
      p.disc(steel, .32, .1, 0, 1, -1.8)
      for (const side of [-1, 1]) {
        p.disc(brass, .06, 1.94, side * .55, 1.69, 0)
        for (const z of [-.95, .95]) p.rod(brass, [side * .55, 1, z], [side * .55, 1.7, z], .06, 12)
      }
    }
  }
  return p.build(id)
}
