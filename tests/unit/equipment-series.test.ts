import { galleryOptions } from '../../src/designer/hlg-parts'
import { describe, expect, it } from 'vitest'
import { bridgeSeries, equipmentSeries } from '../../src/game/data/equipment-series'
import { bridgeShape } from '../../src/game/data/bridge-shape'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import {
  blankDesign, calculateHLGStats, canPlaceHLGPart, defaultHLGDesign, designLayoutFromHLG, equipAuxiliary,
  hlgGridSpec, HLG_PART_BY_ID, HLG_PARTS, makeComponent, normalizeHLGDesign,
} from '../../src/designer/hlg-system'

const destroyer = HULL_CATALOG.find(h => h.shipType === 'destroyer')!
const design = defaultHLGDesign(destroyer)

describe('bridge and auxiliary equipment marks', () => {
  it.each([
    ['part.bridge.dd.front.jp', '12345αβγ', '1', 210],
    ['part.bridge.ca.front.uk', '12345αβγ', '1', 560],
    ['part.bridge.bb.front.jp', '1234567αβγδ', '1', 980],
    ['part.bridge.bb.front.us', '123456αβ', '1', 940],
    ['part.bridge.dd.rear.us', '12345αβ', '1', 170],
    ['part.bridge.ca.rear.de', '12345α', '1', 430],
    ['part.bridge.bb.rear.uk', '1234αβ', '1', 720],
    ['part.aux.em-barrier', '123456αβ', '3', 480],
    ['part.aux.radio-jammer', '123456αβ', '6', 150],
    ['part.aux.damage-control', '123456αβ', '6', 160],
    ['part.aux.flood-control', '123456αβ', '6', 180],
    ['part.aux.radio-sight', '123456αβγ', '6', 120],
    ['part.aux.fire-delay', '123456αβγ', 'γ', 130],
    ['part.aux.autoload.gamma', '123456αβγ', 'γ', 360],
    ['part.aux.sonar', '123456αβγ', '1', 110],
    ['part.aux.convergence', '123456αβγ', 'γ', 420],
  ] as const)('keeps %s at its original weight and makes later marks lighter', (id, marks, original, weight) => {
    const series = equipmentSeries(id)
    const base = HLG_PART_BY_ID[id]!
    expect(series.map(model => model.mark)).toEqual([...marks])
    expect(series.find(model => model.id === id)?.mark).toBe(original)
    expect(base.weight).toBe(weight)
    let previous = Infinity
    for (const model of series) {
      const part = HLG_PART_BY_ID[model.id]!
      if (base.category === 'bridge') {
        const numeral = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'][Number(model.mark) - 1]
        expect(part.name).toContain('艦橋' + (numeral ?? model.mark) + '（')
      } else expect(part.name.endsWith(['I', 'II', 'III', 'IV', 'V', 'VI'][Number(model.mark) - 1] ?? model.mark)).toBe(true)
      const footprint = base.category === 'bridge' ? bridgeShape(model.id)!.footprint : base.footprint
      expect(part).toEqual({ ...base, partId: model.id, name: part.name, weight: part.weight, footprint })
      expect(part.weight).toBeGreaterThan(0)
      expect(part.weight).toBeLessThan(previous)
      previous = part.weight
    }
  })

  it('registers 91 forward and 84 aft bridges in the designer', () => {
    expect(new Set(bridgeSeries).size).toBe(24)
    const ids = bridgeSeries.flatMap(id => equipmentSeries(id).map(model => model.id))
    expect(ids.filter(id => id.includes('.front.'))).toHaveLength(91)
    expect(ids.filter(id => id.includes('.rear.'))).toHaveLength(84)
    expect(HLG_PARTS.filter(p => p.category === 'bridge' && p.seriesId).map(p => p.partId)).toEqual(ids)
  })

  it('keeps all deck plans on the centreline and offers more than one size per series', () => {
    for (const series of bridgeSeries) {
      const sizes = new Set<string>()
      for (const { id } of equipmentSeries(series)) {
        const part = HLG_PART_BY_ID[id]!
        const hull = HULL_CATALOG.find(h => h.shipType === part.allowedShipClasses[0])!
        const { centerC, rows } = hlgGridSpec(hull)
        const { w, h } = part.footprint
        expect(w % 2).toBe(1)
        expect(h % 2).toBe(1)
        sizes.add(w + 'x' + h)
        expect(canPlaceHLGPart(hull, blankDesign(hull), part, { c: centerC, r: Math.floor(rows / 2) }, 0), id).toBe(true)
      }
      expect(sizes.size, series).toBeGreaterThan(1)
    }
  })

  it('fits matching front and rear bridges together and reserves the aft deck for rear bridges', () => {
    for (const id of bridgeSeries.filter(key => key.includes('.front.'))) {
      const front = HLG_PART_BY_ID[id]!
      const rear = HLG_PART_BY_ID[id.replace('.front.', '.rear.')]!
      const hull = HULL_CATALOG.find(h => h.shipType === front.allowedShipClasses[0] && h.minStage === 1)!
      const { centerC, topR, lengthCells } = hlgGridSpec(hull)
      for (const [part, fraction] of [[front, .4], [rear, .6]] as const) {
        const layout = blankDesign(hull)
        const excluded = { c: centerC, r: topR + Math.round(lengthCells * .3) }
        expect(canPlaceHLGPart(hull, layout, part, excluded, 0), part.partId).toBe(false)
        const aft = { c: centerC, r: topR + Math.round(lengthCells * .7) }
        expect(canPlaceHLGPart(hull, layout, part, aft, 0), part.partId).toBe(part === rear)
        const cell = { c: centerC, r: topR + Math.round(lengthCells * fraction) }
        expect(canPlaceHLGPart(hull, layout, part, cell, 0), part.partId).toBe(true)
        layout.components.push(makeComponent(part, cell, 0))
        expect(designLayoutFromHLG(hull, layout).structures.map(s => s.partId)).toEqual([part.partId])
        const opposite = { c: centerC, r: topR + Math.round(lengthCells * (1 - fraction)) }
        expect(canPlaceHLGPart(hull, layout, part === front ? rear : front, opposite, 0)).toBe(true)
      }
    }
  })

  it.each([
    ['dd.front', 'destroyer', ['12345αβγ', '123456αβ', '1234αβ', '12345α']],
    ['ca.front', 'cruiser', ['123456αβ', '123456αβγδ', '12345αβγ', '12345α']],
    ['bb.front', 'battleship', ['1234567αβγδ', '123456αβ', '1234αβ', '12345α']],
    ['dd.rear', 'destroyer', ['12345αβγ', '12345αβ', '1234α', '1234αβ']],
    ['ca.rear', 'cruiser', ['12345αβ', '123456αβγ', '12345αβ', '12345α']],
    ['bb.rear', 'battleship', ['1234567αβγ', '123456α', '1234αβ', '12345α']],
  ] as const)('offers distinct national options for %s', (branch, ship, marks) => {
    const bases = ['jp', 'us', 'uk', 'de'].map((country, i) => {
      const id = `part.bridge.${branch}.${country}`
      const series = equipmentSeries(id)
      expect(series.map(model => model.mark).join('')).toBe(marks[i])
      expect(series[0]?.id).toBe(id)
      const base = HLG_PART_BY_ID[id]!
      expect(base.allowedShipClasses).toEqual([ship])
      expect(base.allowedZones).toEqual(branch.endsWith('.rear') ? ['mid', 'aft', 'deck'] : ['mid', 'deck'])
      for (const [index, variant] of series.entries()) {
        const part = HLG_PART_BY_ID[variant.id]!
        expect(part.seriesId).toBe(id)
        expect(part.weight).toBe(Math.round(base.weight * (1 - index * .02)))
        expect(part.provides).toEqual(base.provides)
      }
      return base
    })
    expect(new Set(bases.map(p => p.weight)).size).toBe(4)
    expect(new Set(bases.map(p => p.provides?.command)).size).toBeGreaterThan(1)
    expect(new Set(bases.map(p => p.provides?.aaControl ?? 0)).size).toBeGreaterThan(1)
    expect(new Set(bases.map(p => p.footprint.w * p.footprint.h)).size).toBeGreaterThan(1)
  })

  it.each([
    ['dd.front.jp', 5, 7, 520, 1, 1],
    ['dd.rear.us', 5, 3, 460, 1, 0],
    ['ca.front.uk', 11, 9, 980, 2, 2],
    ['ca.rear.de', 5, 9, 820, 1, 1],
    ['bb.front.jp', 13, 15, 1600, 3, 2],
    ['bb.front.us', 13, 13, 1550, 3, 3],
    ['bb.rear.uk', 11, 7, 1200, 2, 1],
  ] as const)('sizes %s by deck plan while retaining cost and ratings', (id, w, h, cost, command, aaControl) => {
    const part = HLG_PART_BY_ID['part.bridge.' + id]!
    expect(part.footprint).toEqual({ w, h })
    expect(part.cost).toBe(cost)
    expect(part.provides).toEqual(aaControl ? { command, aaControl } : { command })
  })

  it('keeps the original radar ID and weight and every part ID unique', () => {
    expect(Object.keys(HLG_PART_BY_ID)).toHaveLength(HLG_PARTS.length + galleryOptions.length)
    for (const id of ['part.bridge.dd', 'part.bridge.ca', 'part.bridge.bb', 'unknown']) {
      expect(equipmentSeries(id)).toEqual([])
    }
    expect(HLG_PART_BY_ID['part.aux.radar']).toMatchObject({ name: '電波探信儀I', weight: 80 })
  })

  it('refits a single sonar in place, persists its mark and increases speed', () => {
    const sonar = HLG_PART_BY_ID['part.aux.sonar']!
    const gamma = HLG_PART_BY_ID['part.aux.sonar.mkgamma']!
    const withoutSensors = { ...design, components: design.components.filter(c => c.category !== 'aux') }
    const fitted = equipAuxiliary(destroyer, withoutSensors, sonar)
    expect(fitted).not.toBe(withoutSensors)
    expect(equipAuxiliary(destroyer, fitted, sonar)).toBe(fitted)
    const legacy = { ...fitted, components: [...fitted.components, { ...fitted.components.at(-1)!, id: 'legacy-copy' }] }
    expect(calculateHLGStats(destroyer, legacy).canDeploy).toBe(true)
    const next = equipAuxiliary(destroyer, fitted, gamma)
    expect(next.components).toHaveLength(fitted.components.length)
    expect(next.components.at(-1)).toEqual({ ...fitted.components.at(-1), partId: gamma.partId })
    const before = calculateHLGStats(destroyer, fitted)
    const after = calculateHLGStats(destroyer, next)
    expect(after.totalWeight).toBe(before.totalWeight - sonar.weight + gamma.weight)
    expect(after.speed).toBeGreaterThan(before.speed)
    expect(after.canDeploy).toBe(true)
    const restored = normalizeHLGDesign(destroyer, JSON.parse(JSON.stringify(next)))
    expect(designLayoutFromHLG(destroyer, restored).structures.at(-1)).toMatchObject({
      partId: gamma.partId, name: '新型探信儀γ', internal: true,
    })
    const duplicate = { ...next, components: [...next.components, fitted.components.at(-1)!] }
    expect(calculateHLGStats(destroyer, duplicate).canDeploy).toBe(false)
  })

  it('transfers a lighter bridge into the sortie without moving its mount', () => {
    const withBridge = (partId: string) => ({
      // Allow the deeper late bridge to clear the funnel on the same mount.
      ...design, components: design.components.map(c => c.category === 'bridge'
        ? { ...c, partId, cell: { ...c.cell, r: c.cell.r - 1 } } : c),
    })
    const first = withBridge('part.bridge.dd.front.jp')
    const last = withBridge('part.bridge.dd.front.jp.mkgamma')
    const stats = calculateHLGStats(destroyer, last)
    expect(stats.canDeploy).toBe(true)
    expect(stats.speed).toBeGreaterThan(calculateHLGStats(destroyer, first).speed)
    const bridge = designLayoutFromHLG(destroyer, last).structures.find(s => s.category === 'bridge')
    expect(bridge?.partId).toBe('part.bridge.dd.front.jp.mkgamma')
    expect(bridge?.mount).toEqual(designLayoutFromHLG(destroyer, first).structures.find(s => s.category === 'bridge')?.mount)
  })
})
