import { expect, it } from 'vitest'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import {
  calculateHLGStats, canPlaceHLGPart, defaultHLGDesign, HLG_PART_BY_ID, hlgGridSpec,
  makeComponent, modelRestriction, normalizeHLGDesign, placementIssue, validateHLGDesign,
} from '../../src/designer/hlg-system'

const hull = HULL_CATALOG.find(item => item.templateId === 'hull.battleship.basic')!
const spec = hlgGridSpec(hull)
const cell = (offset: number) => ({ c: spec.centerC, r: spec.topR + Math.floor(spec.lengthCells / 2) + offset })
const model = (name: string) => HLG_PART_BY_ID['part.' + name]!
const mount = (name: string, offset: number) => makeComponent(model(name), cell(offset), 0)

it.each([
  ['funnel.large', 'funnel.large.2'],
  ['funnel.large', 'funnel.large.us'],
  ['boiler.light', 'nuclear.1'],
  ['nuclear.1', 'boiler.light'],
  ['bridge.bb.front.jp', 'bridge.bb.front.us'],
  ['bridge.bb.rear.jp', 'bridge.bb.rear.uk'],
  ['boiler.light', 'boiler.heavy'],
  ['turbine.light', 'turbine.heavy'],
  ['gas.1', 'gas.2'],
  ['nuclear.1', 'nuclear.2'],
])('accepts repeated %s but blocks %s until the existing model is removed', (first, other) => {
  // Allow the battleship bridge and its outlying AA platforms to clear each other.
  const design = { ...defaultHLGDesign(hull), components: [mount(first, first === 'bridge.bb.front.jp' ? -12 : -10)] }
  expect(canPlaceHLGPart(hull, design, model(first), cell(10), 0)).toBe(true)
  expect(canPlaceHLGPart(hull, design, model(other), cell(10), 0)).toBe(false)
  expect(modelRestriction(design, model(other))).toContain(model(first).name)
  const restored = normalizeHLGDesign(hull, { ...design, components: [...design.components, mount(other, 10)] })
  expect(restored.components).toHaveLength(2)
  expect(validateHLGDesign(hull, restored).join()).toContain('型式を統一')
  expect(calculateHLGStats(hull, restored).canDeploy).toBe(false)
  expect(canPlaceHLGPart(hull, { ...design, components: [] }, model(other), cell(10), 0)).toBe(true)
})

it('allows nuclear with steam and gas turbines and repeated identical funnels', () => {
  const design = { ...defaultHLGDesign(hull), components: [mount('turbine.light', -12), mount('gas.1', 0), mount('funnel.large', -15)] }
  expect(canPlaceHLGPart(hull, design, model('nuclear.1'), cell(12), 0)).toBe(true)
  expect(placementIssue(hull, design, model('funnel.large'), cell(15), 0)).toBeUndefined()
})
