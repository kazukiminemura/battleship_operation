import { expect, it } from 'vitest'
import { bridgeShape } from '../../src/game/data/bridge-shape'
import { bridgeModels, equipmentSeries } from '../../src/game/data/equipment-series'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { drawingFrame, partDrawing } from '../../src/designer/drawing-frame'
import { defaultHLGDesign, HLG_PART_BY_ID } from '../../src/designer/hlg-system'

it('gives every national bridge grade a distinct symmetric deck and uses wartime starter kits', () => {
  for (const model of bridgeModels) {
    const levels = equipmentSeries(model.partId)
    const outlines = new Set<string>()
    for (const { id } of levels) {
      const shape = bridgeShape(id)!
      expect(shape).toMatchObject({ country: model.country, hull: model.hull, rear: model.position === 'rear' })
      expect(shape.height).toBeGreaterThan(0)
      outlines.add(JSON.stringify(shape.tiers[0]!.outline))
      for (const tier of shape.tiers) {
        expect(tier.top).toBeGreaterThan(tier.bottom)
        expect(tier.outline.every(([x, y]) => tier.outline.some(([u, v]) => u === x && v === -y))).toBe(true)
      }
    }
    expect(outlines.size).toBe(levels.length)
    expect(bridgeShape('part.bridge.' + model.hull)).toMatchObject({ country: 'jp', hull: model.hull, rear: false })
  }
})

it('uses distinct wartime structures and avoids modern radar at every grade', () => {
  const profiles = new Set<string>()
  for (const model of bridgeModels) {
    const first = bridgeShape(model.partId)!
    if (!first.rear) profiles.add(JSON.stringify(first.tiers))
    for (const level of equipmentSeries(model.partId)) {
      const shape = bridgeShape(level.id)!
      expect(['none', 'yard', 'panel', 'twin', 'bedstead']).toContain(shape.radar)
      for (const tier of shape.tiers) {
        expect(tier.wingSpan).toBeLessThanOrEqual(1)
        expect(Math.abs(tier.wingX) + tier.wingLength / 2).toBeLessThanOrEqual(.5)
      }
    }
  }
  expect(profiles.size).toBe(12)
  const early = bridgeShape('part.bridge.dd.front.us')!
  const late = bridgeShape('part.bridge.dd.front.us.mk6')!
  expect(late.tiers.at(-1)!.outline.length).toBeLessThan(early.tiers.at(-1)!.outline.length)
  expect(late.tiers.at(-1)!.top).toBeLessThan(early.tiers.at(-1)!.top)
})

it.each([['dd', 'destroyer'], ['ca', 'cruiser'], ['bb', 'battleship']])(
  'projects distinct %s dock meshes into both blueprint views', (code, type) => {
    const hull = HULL_CATALOG.find(h => h.shipType === type)!
    const frame = drawingFrame(hull)
    const bridge = defaultHLGDesign(hull).components.find(c => c.category === 'bridge')!
    const views = ['front.jp', 'front.us', 'front.uk', 'front.de', 'front.jp.mk2', 'front.jp.mkalpha', 'rear.jp']
      .map(suffix => {
        const partId = 'part.bridge.' + code + '.' + suffix
        const lines = partDrawing(frame, { ...bridge, partId }, HLG_PART_BY_ID[partId]!)
        expect(!!lines.battery).toBe(code === 'bb' && suffix.startsWith('front'))
        return lines
      })
    for (const view of ['plan', 'side'] as const) {
      expect(views.every(lines => lines[view].length && !/NaN|Infinity/.test(lines[view]))).toBe(true)
      expect(new Set(views.map(lines => lines[view])).size).toBe(views.length)
    }
  })
