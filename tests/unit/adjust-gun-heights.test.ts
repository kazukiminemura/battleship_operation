import { expect, it } from 'vitest'
import { adjustGunHeights } from '../../src/designer/adjust-gun-heights'
import { gunObstructions } from '../../src/designer/gun-obstructions'
import { defaultHLGDesign, HLG_PART_BY_ID, hlgGridSpec, makeComponent, validateHLGDesign } from '../../src/designer/hlg-system'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'

const hull = HULL_CATALOG.find(h => h.templateId === 'hull.battleship.basic')!
const { centerC, topR } = hlgGridSpec(hull)
const part = HLG_PART_BY_ID['part.weapon.weapon.gun.406mm.twin']!
function gun(row: number, height = 0, offset = 0) {
  return { ...makeComponent(part, { c: centerC + offset, r: topR + row }, 0, 0), mountHeight: height }
}

it.each([[0, 0, 0], [8, 8, 8], [8, 0, 8]])('clears a line at %i, %i, %i metres without moving anything', (a, b, c) => {
  const design = { ...defaultHLGDesign(hull), components: [gun(65, a), gun(90, b), gun(115, c)] }
  const original = structuredClone(design)
  const next = adjustGunHeights(hull, design, false)!
  expect(design).toEqual(original)
  expect(next).toBeTruthy()
  expect(gunObstructions(hull, next).size).toBe(0)
  expect(validateHLGDesign(hull, next)).toEqual([])
  next.components.forEach((item, i) => expect(item).toEqual({ ...design.components[i], mountHeight: expect.any(Number) }))
})

it('keeps mirrored guns level only when requested', () => {
  const design = { ...defaultHLGDesign(hull), components: [gun(65, 0, 10), gun(100, 0, 10), gun(100, 0, -10)] }
  expect(validateHLGDesign(hull, design)).toEqual([])
  expect(adjustGunHeights(hull, design, true)?.components.map(c => c.mountHeight)).toEqual([0, 2, 2])
  expect(adjustGunHeights(hull, design, false)?.components.map(c => c.mountHeight)).toEqual([0, 2, 0])
})

it('leaves mutually obstructing guns unchanged', () => {
  const design = { ...defaultHLGDesign(hull), components: [{ ...gun(65), rotation: 180 as const }, gun(100)] }
  const original = structuredClone(design)
  expect(adjustGunHeights(hull, design, true)).toBeNull()
  expect(design).toEqual(original)
})
