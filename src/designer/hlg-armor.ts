import type { HullCatalogEntry } from '../game/data/hull-catalog'
import type { ArmorDefenseKey, HLGPartDefinition, HLGDesign, HLGStats, ArmorDefenseOption } from './hlg-types'
import { HLG_PART_BY_ID } from './hlg-parts'
import { hlgGridSpec, componentRect } from './hlg-grid'
import { mountedWeight } from './hlg-slots'

export const ARMOR_DEFENSE_OPTIONS: ArmorDefenseOption[] = [
  { key: '61cm', label: '対61cm', armorDefense: 90, underwaterDefense: 65, weightAtFullVp: 30000 },
  { key: '56cm', label: '対56cm', armorDefense: 83, underwaterDefense: 50, weightAtFullVp: 24000 },
  { key: '51cm', label: '対51cm', armorDefense: 77, underwaterDefense: 40, weightAtFullVp: 18000 },
  { key: '46cm', label: '対46cm', armorDefense: 70, underwaterDefense: 30, weightAtFullVp: 13000 },
  { key: '43cm', label: '対43cm', armorDefense: 58, underwaterDefense: 28, weightAtFullVp: 9000 },
  { key: '41cm', label: '対41cm', armorDefense: 47, underwaterDefense: 26, weightAtFullVp: 7000 },
  { key: '38cm', label: '対38cm', armorDefense: 38, underwaterDefense: 25, weightAtFullVp: 5000 },
  { key: '36cm', label: '対36cm', armorDefense: 30, underwaterDefense: 24, weightAtFullVp: 3500 },
  { key: '31cm', label: '対31cm', armorDefense: 25, underwaterDefense: 23, weightAtFullVp: 2000 },
  { key: '25cm', label: '対25cm', armorDefense: 20, underwaterDefense: 22, weightAtFullVp: 1000 },
  { key: '20cm', label: '対20cm', armorDefense: 15, underwaterDefense: 21, weightAtFullVp: 500 },
  { key: '15cm', label: '対15cm', armorDefense: 10, underwaterDefense: 20, weightAtFullVp: 250 },
  { key: '14cm', label: '対14cm', armorDefense: 8, underwaterDefense: 20, weightAtFullVp: 100 },
  { key: '12cm', label: '対12cm', armorDefense: 6, underwaterDefense: 20, weightAtFullVp: 80 },
  { key: '10cm', label: '対10cm', armorDefense: 3, underwaterDefense: 20, weightAtFullVp: 40 },
  { key: 'none', label: '無防御', armorDefense: 1, underwaterDefense: 10, weightAtFullVp: 0 },
]

const ARMOR_OPTION_BY_KEY: Record<ArmorDefenseKey, ArmorDefenseOption> = Object.fromEntries(ARMOR_DEFENSE_OPTIONS.map(option => [option.key, option])) as Record<ArmorDefenseKey, ArmorDefenseOption>

export function calculateWeight(hull: HullCatalogEntry, design: HLGDesign): number {
  return calculateArmorStats(hull, design).weight + design.components.reduce((sum, component) => {
    const part = HLG_PART_BY_ID[component.partId]
    return sum + (part ? mountedWeight(part, component.barrels) : 0)
  }, 0)
}

export function calculateArmorStats(hull: HullCatalogEntry | null, design: HLGDesign): {
  belt: ArmorDefenseOption
  deck: ArmorDefenseOption
  vitalPartRatio: number
  defenseScheme: HLGStats['defenseScheme']
  weight: number
} {
  const belt = armorOptionFor(design.armorPlan.belt)
  const deck = armorOptionFor(design.armorPlan.deck)
  const vitalPartRatio = hull ? calculateVitalPartRatio(hull, design) : 54
  const defenseScheme: HLGStats['defenseScheme'] = vitalPartRatio < 54 ? '集中防御' : '完全防御'
  const vpWeightRatio = Math.max(0, Math.min(1, vitalPartRatio / 100))
  const beltWeight = belt.weightAtFullVp * vpWeightRatio * 0.72
  const deckWeight = deck.weightAtFullVp * vpWeightRatio * 0.46
  const bulkheadWeight = Math.max(0, design.armorPlan.bulkhead || 0) * 80 * vpWeightRatio
  return {
    belt,
    deck,
    vitalPartRatio,
    defenseScheme,
    weight: Math.round(beltWeight + deckWeight + bulkheadWeight),
  }
}

export function calculateVitalPartRatio(hull: HullCatalogEntry, design: HLGDesign): number {
  const spec = hlgGridSpec(hull)
  const vitalRects = design.components.flatMap(component => {
    const part = HLG_PART_BY_ID[component.partId]
    if (!part || !isVitalPart(part)) return []
    return [componentRect(component, part)]
  })
  if (vitalRects.length === 0) return 0
  const fore = Math.min(...vitalRects.map(rect => rect.top))
  const aft = Math.max(...vitalRects.map(rect => rect.top + rect.h))
  return Math.max(0, Math.min(100, ((aft - fore) / Math.max(1, spec.lengthCells)) * 100))
}

function isVitalPart(part: HLGPartDefinition): boolean {
  if (part.type === 'aa') return false
  if (part.type) return true
  return part.category === 'bridge' || part.category === 'funnel' || part.category === 'boiler' || part.category === 'turbine'
}

function armorOptionFor(value: number | ArmorDefenseKey): ArmorDefenseOption {
  if (typeof value === 'string') return ARMOR_OPTION_BY_KEY[value] ?? ARMOR_OPTION_BY_KEY.none
  if (value <= 0) return ARMOR_OPTION_BY_KEY.none
  if (value <= 3) return ARMOR_OPTION_BY_KEY['10cm']
  if (value <= 6) return ARMOR_OPTION_BY_KEY['12cm']
  if (value <= 8) return ARMOR_OPTION_BY_KEY['14cm']
  if (value <= 10) return ARMOR_OPTION_BY_KEY['15cm']
  if (value <= 15) return ARMOR_OPTION_BY_KEY['20cm']
  if (value <= 20) return ARMOR_OPTION_BY_KEY['25cm']
  if (value <= 25) return ARMOR_OPTION_BY_KEY['31cm']
  if (value <= 30) return ARMOR_OPTION_BY_KEY['36cm']
  if (value <= 38) return ARMOR_OPTION_BY_KEY['38cm']
  if (value <= 47) return ARMOR_OPTION_BY_KEY['41cm']
  if (value <= 58) return ARMOR_OPTION_BY_KEY['43cm']
  if (value <= 70) return ARMOR_OPTION_BY_KEY['46cm']
  if (value <= 77) return ARMOR_OPTION_BY_KEY['51cm']
  if (value <= 83) return ARMOR_OPTION_BY_KEY['56cm']
  return ARMOR_OPTION_BY_KEY['61cm']
}

export function normalizeArmorPlan(armorPlan: HLGDesign['armorPlan']): HLGDesign['armorPlan'] {
  return {
    belt: armorOptionFor(armorPlan.belt).key,
    deck: armorOptionFor(armorPlan.deck).key,
    bulkhead: armorPlan.bulkhead ?? 0,
  }
}
