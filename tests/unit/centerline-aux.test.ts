import { expect, it } from 'vitest'
import { equipmentSeries } from '../../src/game/data/equipment-series'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { enlargeDesign } from '../../src/designer/data'
import { auxiliaryConflict } from '../../src/designer/hlg-placement'
import {
  auxiliarySlots, calculateHLGStats, calculateVitalPartRatio, canPlaceHLGPart, defaultHLGDesign, designLayoutFromHLG,
  equipAuxiliary, findNearestValidCell, hlgGridSpec, HLG_PART_BY_ID, makeComponent, normalizeHLGDesign, validateHLGDesign,
} from '../../src/designer/hlg-system'

const hull = HULL_CATALOG.find(h => h.templateId === 'hull.destroyer.basic')!
const spec = hlgGridSpec(hull)
const standard = defaultHLGDesign(hull)
const initial = { ...standard, components: standard.components.filter(c => c.category !== 'aux') }
const blank = { ...initial, components: [] }
const radar = HLG_PART_BY_ID['part.aux.radar']!

it('keeps auxiliary positions independent of weapons and fills the first free position', () => {
  const acoustic = HLG_PART_BY_ID['part.aux.acoustic']!
  const upgrade = HLG_PART_BY_ID['part.aux.acoustic.mkbeta']!
  const fitted = equipAuxiliary(hull, initial, acoustic, 7)
  expect(auxiliarySlots(fitted)).toHaveLength(8)
  expect(auxiliarySlots(fitted)[7]?.partId).toBe(acoustic.partId)
  expect(equipAuxiliary(hull, fitted, upgrade, 0)).toBe(fitted)
  for (const slot of [7, -1, 8, 0.5]) expect(equipAuxiliary(hull, fitted, radar, slot)).toBe(fitted)
  const withRadar = equipAuxiliary(hull, fitted, radar)
  expect(auxiliarySlots(withRadar)[0]?.partId).toBe(radar.partId)
  const refitted = equipAuxiliary(hull, withRadar, upgrade)
  expect(validateHLGDesign(hull, refitted)).toEqual([])
  const saved = normalizeHLGDesign(hull, JSON.parse(JSON.stringify(refitted)))
  expect(auxiliarySlots(saved)[7]).toMatchObject({ auxSlot: 7, partId: upgrade.partId })
  expect(designLayoutFromHLG(hull, saved).weapons).toEqual(designLayoutFromHLG(hull, initial).weapons)
})

it.each(['acoustic', 'radar'])('excludes every combined sensor mark with %s in either order', key => {
  for (const { id } of equipmentSeries('part.aux.' + key)) {
    const basic = HLG_PART_BY_ID[id]!
    const withBasic = equipAuxiliary(hull, initial, basic)
    expect(withBasic).not.toBe(initial)
    for (const model of equipmentSeries('part.aux.sonar')) {
      const combined = HLG_PART_BY_ID[model.id]!
      const withCombined = equipAuxiliary(hull, initial, combined)
      expect(withCombined).not.toBe(initial)
      expect(equipAuxiliary(hull, withBasic, combined)).toBe(withBasic)
      expect(equipAuxiliary(hull, withCombined, basic, 1)).toBe(withCombined)
    }
  }
})

it('ignores only the sensor being replaced when checking a refit', () => {
  const sonar = HLG_PART_BY_ID['part.aux.sonar']!
  const loaded = equipAuxiliary(hull, initial, radar, 6)
  const single = auxiliarySlots(loaded)
  expect(auxiliaryConflict(single, sonar, single[6])).toBeUndefined()
  const both = auxiliarySlots(equipAuxiliary(hull, loaded, HLG_PART_BY_ID['part.aux.acoustic']!, 7))
  expect(auxiliaryConflict(both, sonar, both[6])).toContain('併用できません')
})

const battleship = HULL_CATALOG.find(h => h.shipType === 'battleship')!
const bare = { ...defaultHLGDesign(battleship), components: [] }

it.each([
  ['charm', 'em-barrier'], ['bargain', 'ammo-magazine'], ['drain', 'radio-jammer'],
  ['aegis-basic', 'aegis'], ['auto-loader', 'infinite-loader'], ['fantasy-radar', 'satellite-vision'],
])('blocks %s with %s across all marks but allows replacing the conflicting slot', (a, b) => {
  const models = (key: string) => Object.values(HLG_PART_BY_ID)
    .filter(part => (part.seriesId ?? part.partId) === 'part.aux.' + key)
  const left = models(a), right = models(b)
  expect(left.length * right.length).toBeGreaterThan(0)
  for (const first of left) for (const second of right) {
    const one = equipAuxiliary(battleship, bare, first, 0)
    const two = equipAuxiliary(battleship, bare, second, 1)
    expect(one).not.toBe(bare)
    expect(two).not.toBe(bare)
    expect(equipAuxiliary(battleship, one, second)).toBe(one)
    expect(equipAuxiliary(battleship, two, first, 0)).toBe(two)
    const slots = auxiliarySlots(one)
    expect(auxiliaryConflict(slots, second)).toContain(first.name)
    expect(auxiliaryConflict(slots, second, slots[0])).toBeUndefined()
    const standard = defaultHLGDesign(battleship)
    const components = [...standard.components, ...one.components, ...two.components]
    const restored = normalizeHLGDesign(battleship, { ...standard, components })
    expect(validateHLGDesign(battleship, restored)).toContain(`${second.name}と${first.name}は併用できません`)
    expect(calculateHLGStats(battleship, restored).canDeploy).toBe(false)
  }
})

it.each([
  ['radar', 'aegis-basic'], ['radar', 'aegis'], ['radio-sight', 'fire-director'],
  ['convergence', 'perfect-aim'], ['thruster', 'mystery-drive'],
])('still allows complementary auxiliaries %s and %s', (a, b) => {
  const one = equipAuxiliary(battleship, bare, HLG_PART_BY_ID['part.aux.' + a]!)
  const both = equipAuxiliary(battleship, one, HLG_PART_BY_ID['part.aux.' + b]!)
  expect(auxiliarySlots(both).filter(Boolean)).toHaveLength(2)
  expect(validateHLGDesign(battleship, both)).toEqual([])
})

it('preserves conflicting legacy sensors for removal but blocks deployment', () => {
  const items = ['sonar.mk2', 'radar.mk3', 'acoustic'].map(key =>
    makeComponent(HLG_PART_BY_ID['part.aux.' + key]!, { c: 0, r: 0 }, 0))
  const restored = normalizeHLGDesign(hull, { ...initial, components: [...initial.components, ...items] })
  expect(auxiliarySlots(restored).slice(0, 3).map(item => item?.partId)).toEqual(items.map(item => item.partId))
  expect(validateHLGDesign(hull, restored).join()).toContain('併用できません')
  expect(calculateHLGStats(hull, restored).canDeploy).toBe(false)
})

it('blocks a ninth auxiliary and keeps all legacy items available for removal', () => {
  let full = initial
  for (const key of ['acoustic', 'acceleration', 'charm', 'surprise', 'bargain', 'mystery', 'drain', 'explosive']) {
    full = equipAuxiliary(hull, full, HLG_PART_BY_ID['part.aux.' + key]!)
  }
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

it.each(['part.bridge.dd.front.jp', 'part.bridge.dd.rear.us', 'part.funnel.small', 'part.boiler.light', 'part.turbine.light'])('preserves a fitting off-centre %s on placement and reload', id => {
  const part = HLG_PART_BY_ID[id]!
  const preferred = { c: spec.centerC + 1, r: spec.topR + Math.floor(spec.lengthCells / 2) }
  // The Japanese bridge fits off-centre lengthwise. Turned, it spans all seven cells.
  const rotation = id === 'part.bridge.dd.front.jp' ? 0 : 90
  if (rotation === 0) {
    expect(canPlaceHLGPart(hull, blank, part, preferred, 90)).toBe(false)
    expect(findNearestValidCell(hull, blank, part, preferred, 90)).toEqual({ ...preferred, c: spec.centerC })
  }
  expect(canPlaceHLGPart(hull, blank, part, preferred, rotation)).toBe(true)
  expect(findNearestValidCell(hull, blank, part, preferred, rotation)).toEqual(preferred)
  const design = { ...blank, components: [makeComponent(part, preferred, rotation)] }
  expect(validateHLGDesign(hull, design)).toEqual([])
  expect(normalizeHLGDesign(hull, design).components[0]?.cell).toEqual(preferred)
})

it('moves only the overlapping legacy structure and keeps the first position', () => {
  const shifted = initial.components.map(c => c.category === 'bridge' || c.category === 'funnel'
    ? { ...c, cell: { c: spec.centerC + 1, r: initial.components[0]!.cell.r } } : c)
  const restored = normalizeHLGDesign(hull, { ...initial, components: shifted })
  expect(validateHLGDesign(hull, restored)).toEqual([])
  expect(restored.components.map(c => c.instanceId)).toEqual(initial.components.map(c => c.instanceId))
  expect(restored.components[0]?.cell).toEqual(shifted[0]?.cell)
  expect(restored.components[1]?.cell).not.toEqual(shifted[1]?.cell)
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

it.each(['part.bridge.dd', 'part.bridge.dd.front.jp', 'part.bridge.dd.rear.us'])('keeps %s within its permitted deck zones and repairs invalid legacy positions', id => {
  const part = HLG_PART_BY_ID[id]
  if (!part) throw new Error(id)
  for (const fraction of [.2, .8]) {
    const cell = { c: spec.centerC, r: spec.topR + Math.round(spec.lengthCells * fraction) }
    if (id === 'part.bridge.dd.rear.us' && fraction === .8) {
      expect(canPlaceHLGPart(hull, blank, part, cell, 0)).toBe(true)
      continue
    }
    expect(canPlaceHLGPart(hull, blank, part, cell, 0)).toBe(false)
    const old = { ...blank, components: [makeComponent(part, cell, 0)] }
    expect(validateHLGDesign(hull, old).join()).toContain('船体中央部')
    const repaired = normalizeHLGDesign(hull, old)
    expect(repaired.components[0]?.instanceId).toBe(old.components[0]?.instanceId)
    expect(validateHLGDesign(hull, repaired)).toEqual([])
    expect(repaired.components[0]?.cell.c).toBe(spec.centerC)
  }
})

it('allows a single boiler up to the edge on narrow hulls and allows parallel boilers on a wide hull', () => {
  const boiler = HLG_PART_BY_ID['part.boiler.light']
  const wide = HULL_CATALOG.find(item => item.templateId === 'hull.battleship.basic')
  if (!boiler || !wide) throw new Error('Missing boiler or battleship')
  const r = Math.floor(spec.rows / 2)
  expect(canPlaceHLGPart(hull, blank, boiler, { c: spec.centerC, r }, 0)).toBe(true)
  for (const offset of [-1, 1]) {
    expect(canPlaceHLGPart(hull, blank, boiler, { c: spec.centerC + offset, r }, 0)).toBe(true)
    expect(canPlaceHLGPart(hull, blank, boiler, { c: spec.centerC + 2 * offset, r }, 0)).toBe(false)
  }
  const grid = hlgGridSpec(wide)
  const port = { c: grid.centerC - 3, r: Math.floor(grid.rows / 2) }
  const empty = { ...defaultHLGDesign(wide), components: [] }
  expect(canPlaceHLGPart(wide, empty, boiler, port, 0)).toBe(true)
  const one = { ...empty, components: [makeComponent(boiler, port, 0)] }
  expect(canPlaceHLGPart(wide, one, boiler, { ...port, c: grid.centerC + 3 }, 0)).toBe(true)
})
