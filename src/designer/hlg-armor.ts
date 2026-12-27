import type { HullCatalogEntry } from '../game/data/hull-catalog'
import type { ArmorDefenseOption, ArmorDefenseKey, HLGDesign, HLGStats, HLGPartDefinition, HLGGridSpec } from './hlg-types'
import { hlgGridSpec, componentRect } from './hlg-grid'
import { HLG_PART_BY_ID } from './hlg-parts'
import { isMachinery } from './design-area'
import { mountedWeight } from './hlg-slots'

export const CONCENTRATED_LIMIT = 54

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
  const vitalPartRatio = hull ? calculateVitalPartRatio(hull, design) : CONCENTRATED_LIMIT
  const defenseScheme: HLGStats['defenseScheme'] = vitalPartRatio < CONCENTRATED_LIMIT ? '集中防御' : '完全防御'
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
  return vitalSpan(hlgGridSpec(hull), design.components).ratio
}

function vitalSpan(spec: HLGGridSpec, components: HLGDesign['components']) {
  let fore = Infinity
  let aft = -Infinity
  for (const component of components) {
    const part = HLG_PART_BY_ID[component.partId]
    if (!part || !isVitalPart(part)) continue
    const rect = componentRect(component, part)
    fore = Math.min(fore, rect.top)
    aft = Math.max(aft, rect.top + rect.h)
  }
  if (fore === Infinity) return { fore: spec.rows / 2, length: 0, ratio: 0 }
  const length = aft - fore
  return { fore, length, ratio: Math.min(100, length * 100 / spec.lengthCells) }
}

// VP depends on the span, not its position. Show one possible interval around the equipment.
export function vitalPartGuide(spec: HLGGridSpec, components: HLGDesign['components']) {
  const vp = vitalSpan(spec, components)
  const limit = Math.ceil(spec.lengthCells * CONCENTRATED_LIMIT / 100) - 1
  const start = Math.round(vp.fore + (vp.length - limit) / 2)
  return { vp, limit, start: Math.max(0, Math.min(spec.rows - limit, start)) }
}

export function isVitalPart(part: HLGPartDefinition): boolean {
  return part.vital ?? (part.category === 'bridge' || isMachinery(part.category))
}

// Numeric armor values in old designs round up to the next available plate.
const plates = ARMOR_DEFENSE_OPTIONS.filter(option => option.key !== 'none').reverse()

function armorOptionFor(value: number | ArmorDefenseKey): ArmorDefenseOption {
  if (typeof value === 'string') return ARMOR_OPTION_BY_KEY[value] ?? ARMOR_OPTION_BY_KEY.none
  if (value <= 0) return ARMOR_OPTION_BY_KEY.none
  return plates.find(option => value <= option.armorDefense) ?? ARMOR_OPTION_BY_KEY['61cm']
}

export function normalizeArmorPlan(armorPlan: HLGDesign['armorPlan']): HLGDesign['armorPlan'] {
  return {
    belt: armorOptionFor(armorPlan.belt).key,
    deck: armorOptionFor(armorPlan.deck).key,
    bulkhead: armorPlan.bulkhead ?? 0,
  }
}
