import { prototypeBatteries } from '../game/data/default-armament'
import { starterLoadout } from '../game/data/weapon-catalog'
import type { CampaignProgress } from '../game/campaign/progress'
import { HLG_PART_BY_ID, isTorpedoRack, mountCount, type HLGDesign, type HLGPartDefinition } from './hlg-system'

// Price the housing and the extra tubes separately so changing a turret only buys missing tubes.
function tubePrice(part: HLGPartDefinition) {
  return Math.max(1, Math.round(part.cost / (4 + mountCount(part))))
}

export function armamentPrice(part: HLGPartDefinition, barrels?: number) {
  if (!part.type && part.category !== 'aux') return 0
  if (part.type !== 'gun' && !isTorpedoRack(part)) return part.cost
  return part.cost + (mountCount(part, barrels) - mountCount(part)) * tubePrice(part)
}

interface Item { id: string; name: string; count: number; price: number }

function inventory(design: HLGDesign, stock?: CampaignProgress['armaments'], includeLegacy = false) {
  const items = new Map<string, Item>()
  function add(id: string, name: string, count: number, price: number) {
    if (count > 0 && price > 0) items.set(id, { id, name, count: (items.get(id)?.count ?? 0) + count, price })
  }
  function addMount(part: HLGPartDefinition, count: number, barrels?: number) {
    const rack = isTorpedoRack(part)
    add(rack ? `${part.partId}.rack` : part.partId, part.name, count, armamentPrice(part, 1))
    if (part.type === 'gun' || rack) {
      const extra = count * (mountCount(part, barrels) - 1)
      add(`${part.partId}:tube`, `${part.name} ${rack ? '追加発射管' : '追加砲身'}`, extra, tubePrice(part))
    }
  }
  for (const component of design.components) {
    const part = HLG_PART_BY_ID[component.partId]
    if (part) addMount(part, 1, component.barrels)
  }
  // Previously supplied guns and tubes remain in the hull's inventory after
  // refitting the factory preset, including those in old saved blueprints.
  if (includeLegacy && prototypeBatteries[design.hullTemplateId]) {
    for (const weapon of starterLoadout(design.shipClass)) {
      const part = HLG_PART_BY_ID['part.weapon.' + weapon.id]!
      for (const mount of weapon.mounts ?? []) addMount(part, 1, mount.barrels)
    }
  }
  // Older saves paid for whole racks under the original equipment ID.
  for (const [id, count] of Object.entries(stock ?? {})) {
    const part = HLG_PART_BY_ID[id]
    if (part && isTorpedoRack(part)) addMount(part, count)
  }
  return items
}

export function armamentQuote(design: HLGDesign, standard: HLGDesign, stock: CampaignProgress['armaments']) {
  const included = inventory(standard, stock, true)
  const items: Item[] = []
  let total = 0
  for (const item of inventory(design).values()) {
    const count = item.count - (included.get(item.id)?.count ?? 0) - (stock?.[item.id] ?? 0)
    if (count <= 0) continue
    items.push({ ...item, count })
    total += count * item.price
  }
  return { items, total }
}

export function buyArmaments(progress: CampaignProgress, quote: ReturnType<typeof armamentQuote>) {
  if (quote.total > progress.credits) return null
  if (!quote.total) return progress
  const armaments = { ...progress.armaments }
  for (const { id, count } of quote.items) armaments[id] = (armaments[id] ?? 0) + count
  return { ...progress, armaments, credits: progress.credits - quote.total }
}
