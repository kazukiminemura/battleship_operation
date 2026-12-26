import { expect, it } from 'vitest'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { starterGunPart } from '../../src/game/data/weapon-catalog'
import {
  blankDesign, canPlaceHLGPart, findNearestValidCell, hlgGridSpec, HLG_PART_BY_ID, makeComponent, validateHLGDesign,
} from '../../src/designer/hlg-system'

const hull = HULL_CATALOG.find(ship => ship.templateId === 'hull.destroyer.basic')
const gun = HLG_PART_BY_ID[starterGunPart]
if (!hull || !gun) throw new Error('Missing starter destroyer or main gun')
const empty = blankDesign(hull)
const spec = hlgGridSpec(hull)
const stern = { c: spec.centerC, r: spec.topR + spec.lengthCells - 3 }
const inside = { c: stern.c, r: stern.r - 1 }

it('keeps the ring below a raised or rotated main gun inside the rising stern', () => {
  for (const rotation of [0, 90, 180, 270] as const) {
    expect(canPlaceHLGPart(hull, empty, gun, stern, rotation, 0, 8)).toBe(false)
    expect(canPlaceHLGPart(hull, empty, gun, inside, rotation, 0, 8)).toBe(true)
  }
  expect(findNearestValidCell(hull, empty, gun, stern)).toEqual(inside)
  const legacy = { ...empty, components: [makeComponent(gun, stern, 180, 0)] }
  expect(validateHLGDesign(hull, legacy)).toEqual([expect.stringContaining('砲台下部')])
})

it('checks the measured base at the narrowing bow but lets the barrels overhang', () => {
  const wide = HLG_PART_BY_ID['part.weapon.weapon.gun.254mm.l30']
  if (!wide) throw new Error('Missing 254 mm gun')
  const cell = { c: spec.centerC, r: 25 }
  const design = { ...empty, components: [makeComponent(wide, cell, 0, 0)] }
  expect(validateHLGDesign(hull, design)).toEqual([expect.stringContaining('砲台下部')])
  expect(canPlaceHLGPart(hull, empty, wide, { ...cell, r: 40 }, 0, 0)).toBe(true)
  expect(canPlaceHLGPart(hull, empty, gun, cell, 0, 0)).toBe(true)
})
