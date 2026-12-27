import { afterEach, assert, expect, it, vi } from 'vitest'
import { armamentQuote, armamentPrice, buyArmaments } from '../../src/designer/armament-cost'
import { defaultHLGDesign, HLG_PARTS, makeComponent } from '../../src/designer/hlg-system'
import { initialProgress } from '../../src/game/campaign/progress'
import { loadProgress, saveProgress } from '../../src/game/campaign/storage'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { starterGun, starterGunPart } from '../../src/game/data/weapon-catalog'

const hull = HULL_CATALOG.find(h => h.shipType === 'destroyer')
assert(hull)
const standard = defaultHLGDesign(hull)
const gun = HLG_PARTS.find(p => p.partId === starterGunPart)
assert(gun)
const extra = makeComponent(gun, { c: 0, r: 0 }, 0, 0)
const design = { ...standard, components: [...standard.components, extra] }

afterEach(() => vi.unstubAllGlobals())

it('includes the standard complement and never charges for a repositioned mount', () => {
  const moved = standard.components.map(c => ({ ...c, cell: { ...c.cell, r: c.cell.r + 1 } })).reverse()
  const quote = armamentQuote({ ...standard, components: moved }, standard, undefined)
  const progress = initialProgress()
  expect(quote.total).toBe(0)
  expect(buyArmaments(progress, quote)).toBe(progress)
})

it('buys only additional mounts, blocks overdrafts and reuses paid inventory', () => {
  const quote = armamentQuote(design, standard, undefined)
  expect(quote.total).toBe(starterGun.cost)
  const p = { ...initialProgress(), credits: quote.total - 1 }
  expect(buyArmaments(p, quote)).toBeNull()
  expect(p.armaments).toBeUndefined()
  const paid = buyArmaments({ ...p, credits: quote.total }, quote)
  expect(paid?.credits).toBe(0)
  expect(armamentQuote(design, standard, paid?.armaments).total).toBe(0)
  const copy = { ...design, components: [...design.components, { ...extra, instanceId: 'copy' }] }
  expect(armamentQuote(copy, standard, paid?.armaments).total).toBe(starterGun.cost)
  expect(armamentQuote(standard, standard, paid?.armaments).total).toBe(0)
})

it('prices only extra tubes on an owned mount and retains purchases across saves', () => {
  const upgraded = { ...design, components: [...standard.components, { ...extra, barrels: 3 }] }
  const p = { ...initialProgress(), credits: 5000, armaments: { [starterGunPart]: 1 } }
  const quote = armamentQuote(upgraded, standard, p.armaments)
  expect(quote.total).toBe(armamentPrice(gun, 3) - starterGun.cost)
  expect(quote.total).toBeGreaterThan(0)
  const paid = buyArmaments(p, quote)
  assert(paid)
  let saved = ''
  vi.stubGlobal('localStorage', { getItem: () => saved, setItem: (_: string, data: string) => { saved = data } })
  expect(saveProgress(paid)).toBe(true)
  const restored = loadProgress()
  expect(restored.credits).toBe(5000 - quote.total)
  expect(armamentQuote(upgraded, standard, restored.armaments).total).toBe(0)
})

it('charges for all weapon and auxiliary models but excludes machinery and bridges', () => {
  const stock: Record<string, number> = {}
  for (const part of HLG_PARTS) {
    if (!part.type && part.category !== 'aux') {
      expect(armamentPrice(part)).toBe(0)
      continue
    }
    expect(armamentPrice(part)).toBeGreaterThan(0)
    stock[part.partId] = 1
  }
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ armaments: { ...stock, bad: 3, 'part.aux.invalid': -2 } }) })
  expect(loadProgress().armaments).toEqual(stock)
})

it.each(['hull.cruiser.player', 'hull.battleship.basic'])('retains the previously issued outfit on %s', id => {
  const prototype = HULL_CATALOG.find(h => h.templateId === id)!
  const factory = defaultHLGDesign(prototype)
  const old = defaultHLGDesign(prototype, 'starter')
  expect(armamentQuote(old, factory, undefined).total).toBe(0)
  expect(armamentQuote(factory, factory, undefined).total).toBe(0)
})
