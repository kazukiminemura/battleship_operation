import { funnelCountries, funnelShape } from '../game/data/funnel-shape'
import { equipmentCategory, depthMount, type HLGComponentCategory, type HLGPartDefinition } from './hlg-system'

export const CATEGORY_LABEL: Record<HLGComponentCategory | 'all', string> = {
  all: '全部品',
  weapon: '兵装',
  bridge: '艦橋',
  funnel: '煙突',
  boiler: '主缶',
  turbine: '主機',
  aux: '補助兵装',
  armor: '装甲',
}

export const WEAPON_TYPE_LABEL: Record<NonNullable<HLGPartDefinition['type']>, string> = {
  gun: '主砲',
  secondary: '副砲・速射砲',
  torpedo: '魚雷',
  aa: '対空兵装',
  missile: 'ミサイル・噴進砲',
}

export function partSystemMeta(part: HLGPartDefinition): string {
  const notes: string[] = []
  if (part.provides?.power) {
    notes.push(part.engineType === 'turbine' ? `推進 +${part.provides.power}` : `出力 +${part.provides.power}`)
  }
  if (part.requires?.power) notes.push(`出力要求 ${part.requires.power}`)
  if (part.provides?.smokeExhaust) notes.push(`排煙 +${part.provides.smokeExhaust}`)
  if (part.requires?.funnelCapacity) notes.push(`排煙要求 ${part.requires.funnelCapacity}`)
  return notes.length ? ` / ${notes.join(' / ')}` : ''
}

interface PalettePartGroup {
  label: string
  order: number
  parts: HLGPartDefinition[]
}

export function groupPaletteParts(parts: HLGPartDefinition[]): PalettePartGroup[] {
  const groups = new Map<string, PalettePartGroup>()
  for (const part of parts) {
    const label = part.weaponFamily ?? partTypeLabel(part)
    const order = paletteGroupOrder(part)
    const group = groups.get(label)
    if (group) group.parts.push(part)
    else groups.set(label, { label, order, parts: [part] })
  }
  return [...groups.values()]
    .map(group => ({ ...group, parts: group.parts.sort((a, b) => palettePartSort(a) - palettePartSort(b) || a.weight - b.weight || a.name.localeCompare(b.name)) }))
    .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label))
}

export function normalizePartSearch(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
}

export function matchesPalette(part: HLGPartDefinition, category: HLGComponentCategory | 'all', query: string) {
  if (category !== 'all' && equipmentCategory(part) !== category) return false
  return !query || [part.name, part.weaponFamily, paletteKind(part)].some(value => value && normalizePartSearch(value).includes(query))
}

export function paletteKind(part: HLGPartDefinition) {
  const funnel = part.category === 'funnel' && funnelShape(part.partId)
  return partTypeLabel(part) + (funnel ? ' · ' + funnelCountries[funnel.country] : '')
}

function partTypeLabel(part: HLGPartDefinition): string {
  if (depthMount(part)) return '爆雷'
  if (part.weaponFamily === '機雷兵装') return '機雷'
  if (part.type) return WEAPON_TYPE_LABEL[part.type]
  return CATEGORY_LABEL[equipmentCategory(part)]
}

function paletteGroupOrder(part: HLGPartDefinition): number {
  if (part.type === 'gun') return 10
  if (part.type === 'secondary') return 20
  if (part.type === 'torpedo') return 30
  if (part.type === 'aa') return 40
  if (part.type === 'missile') return 50
  if (part.category === 'bridge') return 60
  if (part.category === 'funnel') return 70
  if (equipmentCategory(part) === 'boiler') return 80
  if (part.category === 'turbine') return 90
  if (part.category === 'aux') return 100
  if (part.category === 'armor') return 110
  return 999
}

function palettePartSort(part: HLGPartDefinition): number {
  if (part.type) return part.cost
  return part.weight
}

export function shortPartName(part: HLGPartDefinition): string {
  if (part.category === 'bridge') return '艦橋'
  if (part.category === 'funnel') return '煙'
  if (equipmentCategory(part) === 'boiler') return '缶'
  if (part.category === 'turbine') return '機'
  if (part.category === 'aux') return '補'
  if (part.category === 'armor') return '装'
  if (part.type === 'gun') return '砲'
  if (part.type === 'torpedo') return '雷'
  if (part.type === 'aa') return '対'
  if (part.type === 'missile') return '誘'
  return '兵'
}
