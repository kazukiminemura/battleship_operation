import { HLG_PART_BY_ID, type HLGDesign } from './hlg-system'

export function usesNuclearOnly(design: HLGDesign) {
  let nuclear = false
  for (const component of design.components) {
    const part = HLG_PART_BY_ID[component.partId]
    if (part?.requires?.funnelCapacity) return false
    if (part?.engineType === 'nuclear') nuclear = true
  }
  return nuclear
}

function funnelCounts(design: HLGDesign) {
  const counts = new Map<string, number>()
  for (const { category, partId } of design.components) {
    if (category === 'funnel') counts.set(partId, (counts.get(partId) ?? 0) + 1)
  }
  return counts
}

// Free fittings stay with the blueprint. Count each model once across refits,
// including automatic layouts that already removed the old funnels.
export function returnNuclearFunnels(previous: HLGDesign, next: HLGDesign): HLGDesign {
  if (previous.hullTemplateId !== next.hullTemplateId) return next
  if (previous.funnelStock && !next.funnelStock) next = { ...next, funnelStock: previous.funnelStock }
  if (!usesNuclearOnly(next) || usesNuclearOnly(previous)) return next
  const stock = { ...next.funnelStock }
  const before = funnelCounts(previous)
  const after = funnelCounts(next)
  if (!before.size && !after.size) return next
  for (const [id, count] of [...before, ...after]) stock[id] = Math.max(stock[id] ?? 0, count)
  return { ...next, funnelStock: stock, components: next.components.filter(c => c.category !== 'funnel') }
}

export function spareFunnels(design: HLGDesign) {
  if (!design.funnelStock) return []
  const mounted = funnelCounts(design)
  return Object.entries(design.funnelStock).flatMap(([id, count]) => {
    const part = HLG_PART_BY_ID[id]
    if (part?.category !== 'funnel' || !Number.isSafeInteger(count)) return []
    const available = count - (mounted.get(id) ?? 0)
    return available > 0 ? [{ id, name: part.name, available }] : []
  })
}
