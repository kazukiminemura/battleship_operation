import { prototypeBatteries, prototypeForHull } from '../game/data/default-armament'
import { starterLoadout } from '../game/data/weapon-catalog'
import type { CampaignProgress } from '../game/campaign/progress'
import { HLG_PARTS, HLG_PART_BY_ID, isTorpedoRack, mountCount, type HLGDesign, type HLGPartDefinition } from './hlg-system'

// Price the housing and the extra tubes separately so changing a turret only buys missing tubes.
function tubePrice(part: HLGPartDefinition) {
  return Math.max(1, Math.round(part.cost / (4 + mountCount(part))))
}

export function armamentPrice(part: HLGPartDefinition, barrels?: number) {
  if (!part.type && part.category !== 'aux') return 0
  if (part.type !== 'gun' && !isTorpedoRack(part)) return part.cost
  return part.cost + (mountCount(part, barrels) - mountCount(part)) * tubePrice(part)
}

function stockItems(part: HLGPartDefinition) {
  const { partId, name } = part
  const price = armamentPrice(part, 1)
  if (price <= 0) return []
  const rack = isTorpedoRack(part)
  const items = [{ partId, id: rack ? `${partId}.rack` : partId, name, price }]
  if (part.type === 'gun' || rack) {
    items.push({ partId, id: `${partId}:tube`, name: `${name} ${rack ? '追加発射管' : '追加砲身'}`, price: tubePrice(part) })
  }
  return items
}

const products = new Map(HLG_PARTS.flatMap(stockItems).map(item => [item.id, { ...item, salePrice: Math.floor(item.price / 2) }]))

function inventory(design: HLGDesign, includeLegacy = false) {
  const items = new Map<string, number>()
  function addMount(part: HLGPartDefinition, barrels?: number) {
    for (const { id } of stockItems(part)) {
      const amount = id.endsWith(':tube') ? mountCount(part, barrels) - 1 : 1
      if (amount) items.set(id, (items.get(id) ?? 0) + amount)
    }
  }
  for (const component of design.components) {
    const part = HLG_PART_BY_ID[component.partId]
    if (part) addMount(part, component.barrels)
  }
  // Previously supplied guns and tubes remain in the hull's inventory after
  // refitting the factory preset, including those in old saved blueprints.
  // Destroyers already carry the starter weapons. Don't grant a second set.
  if (includeLegacy && prototypeBatteries[prototypeForHull(design.shipClass, design.hullTemplateId)]) {
    for (const weapon of starterLoadout(design.shipClass)) {
      const part = HLG_PART_BY_ID['part.weapon.' + weapon.id]!
      for (const mount of weapon.mounts ?? []) addMount(part, mount.barrels)
    }
  }
  return items
}

// Older saves bought complete racks. Convert both pieces together so a sale
// cannot re-create the original rack on the next load.
function paidStock(stock: CampaignProgress['armaments']) {
  const paid = { ...stock }
  for (const [id, count] of Object.entries(stock ?? {})) {
    const part = HLG_PART_BY_ID[id]
    if (!part || !isTorpedoRack(part)) continue
    delete paid[id]
    paid[`${id}.rack`] = (paid[`${id}.rack`] ?? 0) + count
    const extra = count * (mountCount(part) - 1)
    if (extra) paid[`${id}:tube`] = (paid[`${id}:tube`] ?? 0) + extra
  }
  return paid
}

export function armamentStock(design: HLGDesign, standard: HLGDesign, stock: CampaignProgress['armaments'],
  catalog: readonly HLGPartDefinition[] = []) {
  const required = inventory(design)
  const included = inventory(standard, true)
  const paid = paidStock(stock)
  const offered = new Set(catalog.flatMap(stockItems).map(item => item.id))
  // Keep the purchase list stationary when an item first enters the inventory.
  const ids = new Set([...offered, ...required.keys(), ...Object.keys(paid)])
  return [...ids].flatMap(id => {
    const item = products.get(id)
    if (!item) return []
    const owned = paid[id] ?? 0
    const demand = Math.max(0, (required.get(id) ?? 0) - (included.get(id) ?? 0))
    if (!owned && !demand && !offered.has(id)) return []
    const used = Math.min(owned, demand)
    return [{ ...item, owned, used, available: owned - used, needed: demand - used }]
  })
}

export function tradeArmament(progress: CampaignProgress, design: HLGDesign, standard: HLGDesign, id: string,
  quantity: number): CampaignProgress | null {
  const item = products.get(id)
  if (!item || !Number.isSafeInteger(quantity) || quantity === 0) return null
  const armaments = paidStock(progress.armaments)
  const owned = armaments[id] ?? 0
  if (quantity < 0) {
    const row = armamentStock(design, standard, armaments).find(entry => entry.id === id)
    if (!row || -quantity > row.available) return null
  }
  const price = quantity > 0 ? item.price : item.salePrice
  const credits = progress.credits - quantity * price
  if (credits < 0 || !Number.isSafeInteger(credits) || !Number.isSafeInteger(owned + quantity)) return null
  if (owned + quantity === 0) delete armaments[id]
  else armaments[id] = owned + quantity
  return { ...progress, armaments, credits }
}

export function armamentQuote(design: HLGDesign, standard: HLGDesign, stock: CampaignProgress['armaments']) {
  const items = armamentStock(design, standard, stock).filter(item => item.needed > 0)
    .map(({ id, name, price, needed }) => ({ id, name, price, count: needed }))
  const total = items.reduce((sum, item) => sum + item.count * item.price, 0)
  return { items, total }
}

export function buyArmaments(progress: CampaignProgress, quote: ReturnType<typeof armamentQuote>) {
  if (quote.total > progress.credits) return null
  if (!quote.total) return progress
  const armaments = { ...progress.armaments }
  for (const { id, count } of quote.items) armaments[id] = (armaments[id] ?? 0) + count
  return { ...progress, armaments, credits: progress.credits - quote.total }
}
