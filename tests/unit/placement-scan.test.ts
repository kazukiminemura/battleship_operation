import { expect, it } from 'vitest'
import { hullById } from '../../src/game/data/hull-catalog'
import { mirroredRotation, mirroredPlacementCell } from '../../src/designer/design-placement'
import { preparePlacement } from '../../src/designer/hlg-placement'
import {
  blankDesign, canPlaceHLGPart, defaultHLGDesign, HLG_PART_BY_ID, hlgGridSpec,
  makeComponent, placementIssue, placementRotation, type HLGCell, type HLGDesign,
} from '../../src/designer/hlg-system'

const dd = hullById.get('hull.destroyer.basic')!
const bb = hullById.get('hull.battleship.basic')!
const gun = HLG_PART_BY_ID['part.weapon.weapon.gun.100mm.l30']!
const rack = HLG_PART_BY_ID['part.weapon.weapon.torpedo.depth']!
const grid = hlgGridSpec(dd)
const cell = (r: number) => ({ c: grid.centerC, r: grid.topR + r - 2 })

function checkGrid(matches: (at: HLGCell) => boolean) {
  const differences: HLGCell[] = []
  for (let r = 0; r < grid.rows; r++) {
    for (let c = 0; c < grid.cols; c++) {
      const at = { c, r }
      if (!matches(at)) differences.push(at)
    }
  }
  expect(differences).toEqual([])
}

it.each([
  ['part.weapon.weapon.gun.100mm.l30', 4, 8, 3],
  ['part.weapon.weapon.torpedo.asw.depth', 4, undefined, undefined],
  ['part.boiler.light', undefined, undefined, undefined],
  ['part.bridge.dd', undefined, undefined, undefined],
] as const)('matches full validation on every destroyer cell for %s', (id, slot, height, barrels) => {
  const part = HLG_PART_BY_ID[id]!
  const design = defaultHLGDesign(dd)
  const original = structuredClone(design)
  const accepts = preparePlacement(dd, design, part, slot, height, barrels)
  checkGrid(at => {
    const rotation = placementRotation(grid, part, at)
    return accepts(at, rotation) === canPlaceHLGPart(dd, design, part, at, rotation, slot, height, barrels)
  })
  expect(design).toEqual(original)
})

it('retains both directions of launch clearance and rejects invalid fixed components and mixed slots', () => {
  const mounted = { ...blankDesign(dd), components: [makeComponent(rack, cell(80), 180, 0)] }
  const accepts = preparePlacement(dd, mounted, gun, 1)
  expect(accepts(cell(88), 180)).toBe(false)
  expect(accepts(cell(30), 0)).toBe(true)
  expect(preparePlacement(dd, mounted, gun, 0)(cell(30), 0)).toBe(false)
  const blocked = { ...blankDesign(dd), components: [makeComponent(gun, cell(88), 180, 1)] }
  expect(preparePlacement(dd, blocked, rack, 0)(cell(80), 180)).toBe(false)
  const invalid = { ...mounted, components: [...mounted.components, ...blocked.components] }
  expect(preparePlacement(dd, invalid, gun, 1)(cell(30), 0)).toBe(false)
})

it('recomputes armour weight as the vital span changes, even on a previously visited row', () => {
  const design: HLGDesign = {
    ...blankDesign(dd), armorPlan: { belt: '46cm', deck: 'none', bulkhead: 0 },
    components: [makeComponent(gun, cell(30), 0, 0)],
  }
  const accepts = preparePlacement(dd, design, gun, 0)
  expect(placementIssue(dd, design, gun, cell(80), 180, 0)).toContain('重量')
  expect(accepts(cell(80), 180)).toBe(false)
  expect(accepts(cell(45), 0)).toBe(true)
  for (let r = 35; r <= 80; r++) {
    for (const angle of [0, 90, 180, 270] as const) {
      expect(accepts(cell(r), angle)).toBe(canPlaceHLGPart(dd, design, gun, cell(r), angle, 0))
    }
  }
})

it('preserves the prototype AA deck and its clearance when scanning a rotated bridge', () => {
  const design = defaultHLGDesign(bb)
  const bridge = design.components.find(c => c.category === 'bridge')!
  const base = { ...design, components: design.components.filter(c => c !== bridge) }
  const part = HLG_PART_BY_ID[bridge.partId]!
  const accepts = preparePlacement(bb, base, part, undefined, undefined, undefined, true)
  expect(accepts(bridge.cell, bridge.rotation)).toBe(true)
  for (const angle of [0, 90, 180, 270] as const) {
    for (let offset = -14; offset <= 14; offset++) {
      const at = { ...bridge.cell, r: bridge.cell.r + offset }
      expect(accepts(at, angle)).toBe(canPlaceHLGPart(bb, base, part, at, angle, undefined, 0, undefined, true))
    }
  }
})

it.each(['part.weapon.weapon.gun.100mm.l30', 'part.boiler.light', 'part.weapon.weapon.torpedo.asw.depth'])(
  'matches independent placement checks for both sides and the centreline of %s', id => {
    const part = HLG_PART_BY_ID[id]!
    const design = blankDesign(dd)
    const mirror = (r: 0 | 90 | 180 | 270) => mirroredRotation(part, r)
    const accepts = preparePlacement(dd, design, part, 1, 0, part.barrels, false, mirror)
    checkGrid(at => {
      const rotation = placementRotation(grid, part, at)
      const opposite = mirroredPlacementCell(dd, at)
      const placed = { ...design, components: [makeComponent(part, at, rotation, 1)] }
      const expected = canPlaceHLGPart(dd, design, part, at, rotation, 1) &&
        (!opposite || canPlaceHLGPart(dd, placed, part, opposite, mirror(rotation), 1))
      return accepts(at, rotation) === expected
    })
  })
