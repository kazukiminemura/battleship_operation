import { CylinderGeometry, MeshStandardMaterial, SphereGeometry, TorusGeometry } from 'three'
import { equipmentSeries } from '../data/equipment-series'
import { MountParts } from './mount-parts'
import { MATERIALS } from './weapon-model'

const silver = new MeshStandardMaterial({ color: 0xa9bbbf, roughness: .45 })
const copper = new MeshStandardMaterial({ color: 0xd9914b, metalness: .4 })
const display = new MeshStandardMaterial({ color: 0x4ccace, emissive: 0x0a373e })

// Research illustrations share a pedestal and a model indicator along its front edge.
export function auxiliaryPreview(series: string, id: string) {
  const key = series.slice('part.aux.'.length)
  const mark = Math.max(0, equipmentSeries(series).findIndex(m => m.id === id))
  const { armor, dark, metal } = MATERIALS
  const p = new MountParts()
  const drum = (material: MeshStandardMaterial, radius: number, height: number, y: number, x = 0, z = 0) =>
    p.add(material, new CylinderGeometry(radius, radius, height, 24), x, y, z)
  p.box(armor, 1.6, .18, 1.4, 0, .09, 0)
  p.box(metal, 1.65, .05, 1.46, 0, .19, 0)
  for (let i = 0; i <= mark; i++) p.box(copper, .035, .085, .07, .8, .09, -.56 + i * .09)

  if (['radar', 'fantasy-radar', 'radio-jammer', 'aegis', 'aegis-basic'].includes(key)) {
    drum(metal, .48, .24, .32)
    drum(silver, .17, .75, .81)
    const width = 1.72 + mark * .055
    p.box(armor, .16, .86, width, 0, 1.38, 0)
    for (let i = 0; i < 4; i++) {
      p.box(silver, .06, .031, width, .1, 1 + i * .25, 0)
    }
    for (let i = 0; i <= 6 + mark; i++) {
      p.box(silver, .05, .84, .026, .1, 1.38, width * (i / (6 + mark) - .5))
    }
    for (const side of [-1, 1]) {
      p.rod(copper, [.11, 1.38, side * width * .47], [.57, 1.38, 0], .025, 8)
    }
    p.box(display, .1, .12, .2, .57, 1.38, 0)
  } else if (key === 'acoustic' || key === 'sonar') {
    const radius = key === 'sonar' ? .62 : .51
    drum(silver, radius + .07, .19, .31)
    drum(dark, radius, .63, .68)
    p.add(metal, new SphereGeometry(radius, 24, 16).scale(1, .73, 1), 0, .96, 0)
    for (let i = 0; i < 12 + mark; i++) {
      const a = i * 2 * Math.PI / (12 + mark)
      drum(key === 'sonar' ? display : copper, .053, .49, .68, radius * Math.cos(a), radius * Math.sin(a))
    }
    drum(silver, radius + .03, .075, .98)
  } else if (['radio-sight', 'convergence', 'fire-director', 'perfect-aim', 'satellite-vision'].includes(key)) {
    drum(armor, .58, .18, .31)
    drum(metal, .45, .67, .72)
    p.disc(silver, .17, 2, 0, .86, 0)
    for (const side of [-1, 1]) {
      const z = side * .88
      p.rod(armor, [-.16, .86, z], [.34, .86, z], .22, 20, false)
      p.rod(display, [.34, .86, z], [.37, .86, z], .15, 20, false)
    }
    drum(silver, .39, .1, 1.09)
    p.box(armor, .28, .24, .48, 0, 1.24, 0)
    p.box(display, .03, .1, .38, .15, 1.24, 0)
  } else if (['autoload.gamma', 'auto-loader', 'ammo-magazine', 'infinite-loader', 'explosive'].includes(key)) {
    for (const side of [-1, 1]) {
      p.box(metal, .11, .86, 1.29, side * .6, .64, 0)
      for (let i = 0; i < 3; i++) {
        const z = .4 * (i - 1)
        drum(copper, .16, .64, .56, side * .22, z)
        p.add(armor, new CylinderGeometry(.04, .16, .36, 16), side * .22, 1.06, z)
      }
    }
    p.box(silver, 1.36, .12, .12, 0, .85, -.62)
  } else if (['thruster', 'mystery-drive', 'flood-control', 'steering'].includes(key)) {
    p.box(metal, .82, .56, .88, 0, .49, 0)
    p.disc(armor, .61, .96, 0, .93, .02)
    p.disc(silver, .64, .1, 0, .93, -.48)
    p.disc(dark, .54, .06, 0, .93, -.55)
    for (let i = 0; i < 6; i++) {
      p.add(copper, new SphereGeometry(.15, 12, 8).scale(.65, 1.65, .4)
        .translate(0, .29, 0).rotateZ(i * Math.PI / 3), 0, .93, -.61)
    }
    p.disc(silver, .16, .2, 0, .93, -.65)
  } else if (['em-barrier', 'gravity-field', 'gravity-stabilizer', 'optical-camo', 'mystery', 'drain'].includes(key)) {
    drum(metal, .55, .23, .33)
    p.add(display, new SphereGeometry(.34, 24, 16), 0, 1, 0)
    for (const angle of [-.8, .8]) {
      p.add(copper, new TorusGeometry(.68, .055, 10, 36).rotateY(angle), 0, 1, 0)
    }
  } else {
    p.box(metal, 1.02, 1.16, 1.17, 0, .8, 0)
    p.box(dark, .1, .71, 1, .51, .96, 0)
    p.box(display, .03, .52, .62, .57, .96, -.1)
    p.box(armor, .53, .18, 1.17, .65, .51, 0)
    for (let i = 0; i < 5; i++) {
      drum(i === 0 ? copper : silver, .062, .08, .63, .77, i * .2 - .4)
      p.box(armor, .63, .04, .05, 0, .6 + i * .12, -.59)
    }
  }
  return p.build(id)
}
