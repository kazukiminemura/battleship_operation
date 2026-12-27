import { expect, it } from 'vitest'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import {
  blankDesign, canPlaceHLGPart, defaultHLGDesign, HLG_PART_BY_ID, hlgDesignToLoadout,
  hlgGridSpec, makeComponent, placementIssue, placementRotation, validateHLGDesign,
} from '../../src/designer/hlg-system'
import { quickOutfit } from '../../src/designer/quick-outfit'

const hull = HULL_CATALOG.find(h => h.templateId === 'hull.destroyer.basic')!
const spec = hlgGridSpec(hull)
const cell = (r: number, offset = 0) => ({ c: spec.centerC + offset, r: spec.topR + r - 2 })
const empty = blankDesign(hull)
const torpedo = (id: string) => HLG_PART_BY_ID['part.weapon.weapon.torpedo.' + id]!
const rocket = torpedo('asw.depth')

it('requires a physical platform inside the deck even when all track cells fit', () => {
  const tubes = torpedo('610mm.dd')
  expect(placementIssue(hull, empty, tubes, cell(5), 90, 0)).toContain('台座')
  expect(canPlaceHLGPart(hull, empty, tubes, cell(6), 90, 0)).toBe(true)
})

it.each(['depth', 'depth.ii'])('requires a clear aft projection lane for %s', id => {
  const rack = torpedo(id)
  expect(placementIssue(hull, empty, rack, cell(48), 180, 0)).toContain('艦尾')
  expect(canPlaceHLGPart(hull, empty, rack, cell(80), 180, 0)).toBe(true)
  const mounted = { ...empty, components: [makeComponent(rack, cell(80), 180, 0)] }
  const obstacle = HLG_PART_BY_ID['part.weapon.weapon.gun.100mm.l30']!
  expect(placementIssue(hull, mounted, obstacle, cell(88), 180, 1)).toContain('投射方向')
})

it('points rocket racks towards the bow or the same broadside as the combat arc', () => {
  expect(canPlaceHLGPart(hull, empty, rocket, cell(4), 0, 0)).toBe(true)
  expect(canPlaceHLGPart(hull, empty, rocket, cell(48), 0, 0)).toBe(false)
  for (const sign of [-1, 1]) {
    const position = cell(48, sign * 2)
    const rotation = placementRotation(spec, rocket, position)
    expect(rotation).toBe(sign === 1 ? 90 : 270)
    expect(canPlaceHLGPart(hull, empty, rocket, position, rotation, 0)).toBe(true)
    const design = { ...empty, components: [makeComponent(rocket, position, rotation, 0)] }
    expect(hlgDesignToLoadout(hull, design)[0]?.firingArc?.center).toBe(sign * Math.PI / 2)
  }
})

it('starts with only a stern rack and never substitutes a depth charge for ordinary torpedoes', () => {
  const design = defaultHLGDesign(hull)
  expect(validateHLGDesign(hull, design)).toEqual([])
  expect(hlgDesignToLoadout(hull, design).filter(w => w.id.includes('depth'))).toMatchObject([
    { id: 'weapon.torpedo.depth', firingArc: { center: Math.PI } },
  ])
  design.components = design.components.filter(c => c.partId !== torpedo('533mm.basic').partId)
  const result = quickOutfit(hull, design, 'torpedo')
  if ('reason' in result) throw new Error(result.reason)
  expect(result.added.partId).toBe(torpedo('533mm.basic').partId)
})
