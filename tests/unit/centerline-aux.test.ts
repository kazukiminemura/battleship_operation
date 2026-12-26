import { expect, it } from 'vitest'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { enlargeDesign } from '../../src/designer/data'
import {
  auxiliarySlots, calculateHLGStats, calculateVitalPartRatio, canPlaceHLGPart, defaultHLGDesign, designLayoutFromHLG,
  equipAuxiliary, findNearestValidCell, hlgGridSpec, HLG_PART_BY_ID, makeComponent, normalizeHLGDesign, validateHLGDesign,
} from '../../src/designer/hlg-system'

const hull = HULL_CATALOG.find(h => h.templateId === 'hull.destroyer.basic')!
const spec = hlgGridSpec(hull)
const initial = defaultHLGDesign(hull)
const blank = { ...initial, components: [] }
const radar = HLG_PART_BY_ID['part.aux.radar']!

it('keeps auxiliary positions independent of weapons and fills the first free position', () => {
  const sonar = HLG_PART_BY_ID['part.aux.sonar']
  const upgrade = HLG_PART_BY_ID['part.aux.sonar.mkgamma']
  if (!sonar || !upgrade) throw new Error('Missing sonar')
  const fitted = equipAuxiliary(hull, initial, sonar, 7)
  expect(auxiliarySlots(fitted)).toHaveLength(8)
  expect(auxiliarySlots(fitted)[7]?.partId).toBe(sonar.partId)
  expect(equipAuxiliary(hull, fitted, upgrade, 0)).toBe(fitted)
  for (const slot of [7, -1, 8, 0.5]) expect(equipAuxiliary(hull, fitted, radar, slot)).toBe(fitted)
  const withRadar = equipAuxiliary(hull, fitted, radar)
  expect(auxiliarySlots(withRadar)[0]?.partId).toBe(radar.partId)
  const refitted = equipAuxiliary(hull, withRadar, upgrade)
  const saved = normalizeHLGDesign(hull, JSON.parse(JSON.stringify(refitted)))
  expect(auxiliarySlots(saved)[7]).toMatchObject({ auxSlot: 7, partId: upgrade.partId })
  expect(designLayoutFromHLG(hull, saved).weapons).toEqual(designLayoutFromHLG(hull, initial).weapons)
})

it('blocks a ninth auxiliary and keeps all legacy items available for removal', () => {
  let full = initial
  for (let slot = 0; slot < 8; slot++) full = equipAuxiliary(hull, full, radar)
  expect(auxiliarySlots(full).filter(Boolean)).toHaveLength(8)
  expect(validateHLGDesign(hull, full)).toEqual([])
  expect(equipAuxiliary(hull, full, radar)).toBe(full)
  const items = Array.from({ length: 9 }, () => makeComponent(radar, { c: 0, r: 0 }, 0))
  const legacy = { ...initial, components: [...initial.components, ...items] }
  const restored = normalizeHLGDesign(hull, legacy)
  expect(auxiliarySlots(restored).map(item => item?.instanceId)).toEqual(items.map(item => item.instanceId))
  expect(auxiliarySlots(restored).map(item => item?.auxSlot)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
  expect(items[0]?.auxSlot).toBeUndefined()
  expect(validateHLGDesign(hull, restored).join()).toContain('補助兵装は8基まで')
  expect(calculateHLGStats(hull, restored).canDeploy).toBe(false)
  expect(normalizeHLGDesign(hull, restored)).toEqual(restored)
})

it('repairs missing, invalid and duplicate auxiliary slots without displacing a reserved slot', () => {
  const components = [undefined, 0, 0, 999999, -1].map(auxSlot => ({
    ...makeComponent(radar, { c: 0, r: 0 }, 0), auxSlot,
  }))
  const restored = normalizeHLGDesign(hull, { ...initial, components })
  expect(restored.components.map(c => c.auxSlot)).toEqual([1, 0, 2, 3, 4])
})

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

it.each(['part.bridge.dd', 'part.bridge.dd.front.jp', 'part.bridge.dd.rear.us'])('keeps the full %s footprint amidships and repairs legacy positions', id => {
  const part = HLG_PART_BY_ID[id]
  if (!part) throw new Error(id)
  for (const fraction of [.2, .8]) {
    const cell = { c: spec.centerC, r: spec.topR + Math.round(spec.lengthCells * fraction) }
    expect(canPlaceHLGPart(hull, blank, part, cell, 0)).toBe(false)
    const old = { ...blank, components: [makeComponent(part, cell, 0)] }
    expect(validateHLGDesign(hull, old).join()).toContain('船体中央部')
    const repaired = normalizeHLGDesign(hull, old)
    expect(repaired.components[0]?.instanceId).toBe(old.components[0]?.instanceId)
    expect(validateHLGDesign(hull, repaired)).toEqual([])
    expect(repaired.components[0]?.cell.c).toBe(spec.centerC)
  }
})

it('centres a single boiler on narrow hulls and allows parallel boilers on a wide hull', () => {
  const boiler = HLG_PART_BY_ID['part.boiler.light']
  const wide = HULL_CATALOG.find(item => item.templateId === 'hull.battleship.basic')
  if (!boiler || !wide) throw new Error('Missing boiler or battleship')
  const r = Math.floor(spec.rows / 2)
  expect(canPlaceHLGPart(hull, blank, boiler, { c: spec.centerC, r }, 0)).toBe(true)
  for (const offset of [-1, 1]) {
    expect(canPlaceHLGPart(hull, blank, boiler, { c: spec.centerC + offset, r }, 0)).toBe(false)
  }
  const grid = hlgGridSpec(wide)
  const port = { c: grid.centerC - 3, r: Math.floor(grid.rows / 2) }
  const empty = { ...defaultHLGDesign(wide), components: [] }
  expect(canPlaceHLGPart(wide, empty, boiler, port, 0)).toBe(true)
  const one = { ...empty, components: [makeComponent(boiler, port, 0)] }
  expect(canPlaceHLGPart(wide, one, boiler, { ...port, c: grid.centerC + 3 }, 0)).toBe(true)
})
