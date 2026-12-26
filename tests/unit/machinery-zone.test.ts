import { expect, it } from 'vitest'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { isMachinery } from '../../src/designer/design-area'
import {
  blankDesign, canPlaceHLGPart, defaultHLGDesign, findNearestValidCell, hlgCellZones, hlgGridSpec,
  HLG_PARTS, makeComponent, normalizeHLGDesign, validateHLGDesign,
} from '../../src/designer/hlg-system'

const hull = HULL_CATALOG.find(h => h.templateId === 'hull.destroyer.basic')
if (!hull) throw new Error('Missing destroyer')
const spec = hlgGridSpec(hull)
const cell = (r: number) => ({ c: spec.centerC, r })
const mid = Array.from({ length: spec.rows }, (_, r) => cell(r))
  .filter(point => hlgCellZones(hull, point).includes('mid'))
const blank = blankDesign(hull)

it('fixes machinery orientation and requires the full footprint to be amidships', () => {
  const center = mid[Math.floor(mid.length / 2)]
  const first = mid.at(0)
  const last = mid.at(-1)
  if (!center || !first || !last) throw new Error('Missing central zone')
  for (const part of HLG_PARTS.filter(p => isMachinery(p.category) && p.allowedShipClasses.includes(hull.shipType))) {
    for (const rotation of [0, 90] as const) {
      expect(makeComponent(part, center, rotation).rotation).toBe(part.engineType === 'turbine' ? 90 : 0)
      expect(canPlaceHLGPart(hull, blank, part, center, rotation)).toBe(true)
      for (const edge of [first, last]) {
        expect(canPlaceHLGPart(hull, blank, part, edge, rotation)).toBe(false)
      }
    }
  }
})

it('restores a stern boiler into a free central position without removing other equipment', () => {
  const design = defaultHLGDesign(hull)
  const part = HLG_PARTS.find(p => p.partId === 'part.boiler.light')
  if (!part) throw new Error('Missing boiler')
  const stern = cell(spec.topR + spec.lengthCells - 9)
  const boiler = makeComponent(part, stern, 0)
  const old = { ...design, components: [...design.components, boiler] }
  expect(validateHLGDesign(hull, old).join()).toContain('船体中央部')
  const restored = normalizeHLGDesign(hull, old)
  expect(restored.components.at(-1)?.cell).toEqual(findNearestValidCell(hull, design, part, stern))
  expect(restored.components.map(c => c.instanceId)).toEqual(old.components.map(c => c.instanceId))
  expect(validateHLGDesign(hull, restored)).toEqual([])
  expect(boiler.cell).toEqual(stern)
})

it('repositions a sideways legacy turbine if straightening it would overlap a boiler', () => {
  const turbine = HLG_PARTS.find(p => p.partId === 'part.turbine.light')
  const boiler = HLG_PARTS.find(p => p.partId === 'part.boiler.light')
  if (!turbine || !boiler) throw new Error('Missing machinery')
  const r = spec.topR + Math.floor(spec.lengthCells / 2)
  const original = makeComponent(boiler, cell(r), 0)
  const sideways = { ...makeComponent(turbine, cell(r + 4), 90), rotation: 0 as const }
  const restored = normalizeHLGDesign(hull, { ...blank, components: [original, sideways] })
  expect(restored.components[0]).toEqual(original)
  expect(restored.components[1]).toMatchObject({ instanceId: sideways.instanceId, rotation: 90 })
  expect(restored.components[1]?.cell).not.toEqual(sideways.cell)
  expect(sideways.rotation).toBe(0)
  expect(validateHLGDesign(hull, restored)).toEqual([])
})
