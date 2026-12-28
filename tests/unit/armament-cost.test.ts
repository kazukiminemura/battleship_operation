import { afterEach, assert, expect, it, vi } from 'vitest'
import { armamentQuote, armamentPrice, armamentStock, buyArmaments, tradeArmament } from '../../src/designer/armament-cost'
import { defaultHLGDesign, HLG_PARTS, makeComponent } from '../../src/designer/hlg-system'
import { initialProgress } from '../../src/game/campaign/progress'
import { loadProgress, saveProgress } from '../../src/game/campaign/storage'
import { HULL_CATALOG, hullById } from '../../src/game/data/hull-catalog'
import { starterGun, starterGunPart } from '../../src/game/data/weapon-catalog'

const hull = HULL_CATALOG.find(h => h.shipType === 'destroyer')
assert(hull)
const standard = defaultHLGDesign(hull)
const gun = HLG_PARTS.find(p => p.partId === starterGunPart)
assert(gun)
const extra = makeComponent(gun, { c: 0, r: 0 }, 0, 0)
const design = { ...standard, components: [...standard.components, extra] }

afterEach(() => vi.unstubAllGlobals())

it('offers unowned parts and buys spares while protecting the fitted quantity', () => {
  const p = { ...initialProgress(), credits: 2 * starterGun.cost }
  expect(armamentStock(standard, standard, undefined)).toEqual([])
  const offers = armamentStock(standard, standard, undefined, [gun])
  expect(offers.map(row => row.id)).toEqual([starterGunPart, starterGunPart + ':tube'])
  expect(armamentStock(design, standard, undefined)).toMatchObject([{ needed: 1, owned: 0, used: 0 }])
  const paid = tradeArmament(p, standard, standard, starterGunPart, 2)!
  expect(paid.credits).toBe(0)
  expect(armamentStock(design, standard, paid.armaments)).toMatchObject([{ owned: 2, available: 1, used: 1, needed: 0 }])
  expect(tradeArmament(paid, design, standard, starterGunPart, -2)).toBeNull()
  const sold = tradeArmament(paid, design, standard, starterGunPart, -1)!
  expect(sold.credits).toBe(Math.floor(starterGun.cost / 2))
  expect(paid.armaments).toEqual({ [starterGunPart]: 2 })
  expect(armamentQuote(design, standard, sold.armaments).total).toBe(0)
  expect(tradeArmament(sold, design, standard, starterGunPart, -1)).toBeNull()
  const empty = tradeArmament(sold, standard, standard, starterGunPart, -1)!
  expect(empty.armaments).toEqual({})
  expect(armamentQuote(design, standard, empty.armaments).total).toBe(starterGun.cost)
  expect(tradeArmament(empty, standard, standard, starterGunPart, -1)).toBeNull()
})

it('refuses overdrafts, malformed orders and unpriced equipment', () => {
  const p = { ...initialProgress(), credits: starterGun.cost - 1 }
  for (const n of [0, 1, -1, .5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    expect(tradeArmament(p, standard, standard, starterGunPart, n)).toBeNull()
  }
  for (const id of ['part.weapon.unknown', HLG_PARTS.find(part => !armamentPrice(part))!.partId]) {
    expect(tradeArmament(p, standard, standard, id, 1)).toBeNull()
  }
})

it('sells tubes separately from a legacy rack and persists only the remaining pieces', () => {
  const rack = 'part.weapon.weapon.torpedo.533mm.basic'
  const p = { ...initialProgress(), armaments: { [rack]: 1, [rack + ':tube']: 1 } }
  const mount = standard.components.find(c => c.partId === rack)!
  const fitted = { ...standard, components: [...standard.components, { ...mount, barrels: 2 }] }
  const rows = armamentStock(fitted, standard, p.armaments)
  expect(rows).toMatchObject([
    { id: rack + '.rack', partId: rack, owned: 1, used: 1, available: 0 },
    { id: rack + ':tube', partId: rack, owned: 3, used: 1, available: 2 },
  ])
  expect(tradeArmament(p, fitted, standard, rack + '.rack', -1)).toBeNull()
  const sold = tradeArmament(p, fitted, standard, rack + ':tube', -2)!
  let saved = ''
  vi.stubGlobal('localStorage', { getItem: () => saved, setItem: (_: string, data: string) => { saved = data } })
  expect(saveProgress(sold)).toBe(true)
  const restored = loadProgress()
  expect(restored.armaments).toEqual({ [rack + '.rack']: 1, [rack + ':tube']: 1 })
  expect(restored.credits).toBe(p.credits + 2 * rows[1]!.salePrice)
  expect(armamentQuote(fitted, standard, restored.armaments).total).toBe(0)
})

it('trades auxiliary equipment without selling factory supplies', () => {
  const aux = HLG_PARTS.find(part => part.category === 'aux')!
  const p = { ...initialProgress(), credits: aux.cost }
  const paid = tradeArmament(p, standard, standard, aux.partId, 1)!
  const fitted = { ...standard, components: [...standard.components, makeComponent(aux, { c: 1, r: 1 }, 0)] }
  expect(tradeArmament(paid, fitted, standard, aux.partId, -1)).toBeNull()
  expect(tradeArmament(paid, standard, standard, aux.partId, -1)?.credits).toBe(Math.floor(aux.cost / 2))
})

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

it.each([
  'hull.cruiser.player', 'hull.battleship.basic', 'hull.ca.elite', 'hull.bb.fast',
  'hull.national.jp.ca.1', 'hull.national.jp.ca.7', 'hull.national.jp.bb.1',
])('retains the previously issued outfit on %s', id => {
  const hull = hullById.get(id)!
  const factory = defaultHLGDesign(hull)
  const old = defaultHLGDesign(hull, 'starter')
  expect(armamentQuote(old, factory, undefined).total).toBe(0)
  expect(armamentQuote(factory, factory, undefined).total).toBe(0)
  for (const outfit of [factory, old]) {
    const main = outfit.components.find(c => c.partId.startsWith('part.weapon.weapon.gun.'))!
    const duplicate = { ...outfit, components: [...outfit.components, { ...main, instanceId: 'extra' }] }
    expect(armamentQuote(duplicate, factory, undefined).total).toBeGreaterThan(0)
  }
})
