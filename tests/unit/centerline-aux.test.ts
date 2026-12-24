import { expect, it } from 'vitest'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { enlargeDesign } from '../../src/designer/data'
import {
  calculateHLGStats, calculateVitalPartRatio, canPlaceHLGPart, defaultHLGDesign, designLayoutFromHLG,
  equipAuxiliary, findNearestValidCell, hlgGridSpec, HLG_PART_BY_ID, makeComponent, normalizeHLGDesign, validateHLGDesign,
} from '../../src/designer/hlg-system'

const hull = HULL_CATALOG.find(h => h.templateId === 'hull.destroyer.basic')!
const spec = hlgGridSpec(hull)
const initial = defaultHLGDesign(hull)
const blank = { ...initial, components: [] }
const radar = HLG_PART_BY_ID['part.aux.radar']!

it.each(['part.bridge.dd.front.jp', 'part.bridge.dd.rear.us', 'part.funnel.small'])('limits %s to the centreline including rotate and auto-place', id => {
  const part = HLG_PART_BY_ID[id]!
  const preferred = { c: spec.centerC + 1, r: spec.topR + Math.floor(spec.lengthCells / 2) }
  expect(canPlaceHLGPart(hull, blank, part, preferred, 90)).toBe(false)
  const centered = findNearestValidCell(hull, blank, part, preferred, 90)!
  expect(centered.c).toBe(spec.centerC)
  expect(canPlaceHLGPart(hull, blank, part, centered, 90)).toBe(true)
  const old = { ...blank, components: [makeComponent(part, preferred, 90)] }
  expect(validateHLGDesign(hull, old).join()).toContain('中心線')
  expect(normalizeHLGDesign(hull, old).components[0]?.cell).toEqual(centered)
  expect(old.components[0]?.cell).toEqual(preferred)
})

it('re-centres legacy structures around occupied stations without losing any parts', () => {
  const shifted = initial.components.map(c => c.category === 'bridge' || c.category === 'funnel'
    ? { ...c, cell: { c: spec.centerC + 1, r: initial.components[0]!.cell.r } } : c)
  const restored = normalizeHLGDesign(hull, { ...initial, components: shifted })
  expect(validateHLGDesign(hull, restored)).toEqual([])
  expect(restored.components.map(c => c.instanceId)).toEqual(initial.components.map(c => c.instanceId))
  expect(restored.components.filter(c => ['bridge', 'funnel'].includes(c.category)).every(c => c.cell.c === spec.centerC)).toBe(true)
})

it('counts internal equipment without occupying space, even for an old radar placed over a bridge', () => {
  const next = equipAuxiliary(hull, initial, radar)
  const aux = next.components.at(-1)!
  expect(aux.partId).toBe(radar.partId)
  expect(canPlaceHLGPart(hull, blank, radar, initial.components[0]!.cell, 0)).toBe(false)
  expect(calculateHLGStats(hull, next).totalWeight).toBe(calculateHLGStats(hull, initial).totalWeight + radar.weight)
  expect(calculateVitalPartRatio(hull, next)).toBe(calculateVitalPartRatio(hull, initial))
  aux.cell = initial.components[0]!.cell
  expect(validateHLGDesign(hull, next)).toEqual([])
  const layout = designLayoutFromHLG(hull, next)
  expect(layout.structures.find(s => s.partId === radar.partId)).toMatchObject({ internal: true })
  expect(layout.weapons).toEqual(designLayoutFromHLG(hull, initial).weapons)
  const larger = HULL_CATALOG.find(h => h.shipType === hull.shipType && hlgGridSpec(h).lengthM > spec.lengthM)!
  expect(enlargeDesign(hull, larger, next)?.components.at(-1)?.instanceId).toBe(aux.instanceId)
  expect(equipAuxiliary(hull, initial, HLG_PART_BY_ID['part.aux.em-barrier']!)).toBe(initial)
  const full = { ...initial, components: Array(100).fill(aux) }
  expect(equipAuxiliary(hull, full, radar)).toBe(full)
})
