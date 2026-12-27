import { expect, it } from 'vitest'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import {
  blankDesign, hlgGridSpec, HLG_PART_BY_ID, makeComponent, normalizeHLGDesign, validateHLGDesign,
} from '../../src/designer/hlg-system'

const hull = HULL_CATALOG.find(h => h.templateId === 'hull.destroyer.basic')!
const grid = hlgGridSpec(hull)
const middle = { c: grid.centerC, r: Math.floor(grid.rows / 2) }
const bridge = HLG_PART_BY_ID['part.bridge.dd']!

it('moves the enlarged bridge away from a saved gun without rewriting its slot or the original save', () => {
  // The previous 5x5 bridge and a 3x3 gun fitted four rows apart.
  const aa = HLG_PART_BY_ID['part.weapon.weapon.aa.heavy']!
  const gun = makeComponent(aa, { ...middle, r: middle.r - 4 }, 0, 3)
  const saved = { ...blankDesign(hull), components: [makeComponent(bridge, middle, 0), gun] }
  const original = structuredClone(saved)
  expect(validateHLGDesign(hull, saved).length).toBeGreaterThan(0)
  const restored = normalizeHLGDesign(hull, saved)
  expect(validateHLGDesign(hull, restored)).toEqual([])
  expect(restored.components[0]?.cell).toEqual({ ...middle, r: middle.r + 1 })
  expect(restored.components[1]).toEqual(gun)
  expect(saved).toEqual(original)
  expect(normalizeHLGDesign(hull, restored)).toEqual(restored)
})

it('turns a saved bridge only if it no longer fits anywhere across the beam', () => {
  const large = HLG_PART_BY_ID['part.bridge.dd.front.jp.mkalpha']!
  const sideways = makeComponent(large, middle, 90)
  const corrected = normalizeHLGDesign(hull, { ...blankDesign(hull), components: [sideways] })
  expect(corrected.components[0]).toEqual({ ...sideways, rotation: 0 })
  expect(validateHLGDesign(hull, corrected)).toEqual([])
  const smaller = makeComponent(bridge, { ...middle, c: middle.c + 1 }, 90)
  const shifted = normalizeHLGDesign(hull, { ...blankDesign(hull), components: [smaller] })
  expect(shifted.components[0]).toEqual({ ...smaller, cell: middle })
})

it('retains an unplaceable bridge and its warning when the old deck is full', () => {
  // Six 5-row bridges used to fit across the 36-row central zone. Six 7-row ones cannot.
  const components = [-13, -8, -3, 2, 7, 12].map(offset =>
    makeComponent(bridge, { ...middle, r: middle.r + offset }, 0))
  const restored = normalizeHLGDesign(hull, { ...blankDesign(hull), components })
  expect(restored.components.map(c => c.instanceId)).toEqual(components.map(c => c.instanceId))
  expect(validateHLGDesign(hull, restored).length).toBeGreaterThan(0)
})
