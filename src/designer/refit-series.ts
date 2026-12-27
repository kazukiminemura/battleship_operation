import { equipmentSeries } from '../game/data/equipment-series'
import { gunConditions } from '../game/data/gun-research'
import { weaponFamilies } from '../game/data/weapon-branches'
import { ballisticProfile } from '../game/simulation/gun-profiles'
import type { HLGPartDefinition } from './hlg-system'

// Starter models precede the first researchable model in both pickers.
const starters = new Map([
  ['machinegun.MG20', 'part.weapon.weapon.aa.20mm.dd'],
  ['torpedo.T', 'part.weapon.weapon.torpedo.533mm.basic'],
])
const lines = new Map<string, { series: string; rank: number }>()
export const machinegunLines: string[][] = []
for (const [key, family] of Object.entries(weaponFamilies)) {
  for (const group of family.groups) for (const column of group.columns) {
    const series = key + '.' + column.key
    const starter = starters.get(series)
    if (starter) lines.set(starter, { series, rank: 0 })
    column.ids.forEach((id, i) => lines.set(id, { series, rank: i + 1 }))
    if (key === 'machinegun') machinegunLines.push(starter ? [starter, ...column.ids] : column.ids)
  }
}

export function refitLine(part: HLGPartDefinition) {
  if (part.seriesId) {
    const rank = equipmentSeries(part.seriesId).findIndex(model => model.id === part.partId)
    if (rank >= 0) return { series: part.seriesId, rank }
  }
  if (gunConditions.has(part.partId)) {
    const gun = ballisticProfile(part.partId.slice('part.weapon.'.length))
    if (gun) return { series: 'gun.' + gun.caliber, rank: gun.barrelLength }
  }
  return lines.get(part.partId)
}

export function refitCandidates(current: HLGPartDefinition | null, choices: HLGPartDefinition[]) {
  const installed = current && refitLine(current)
  return choices.map(part => {
    const line = installed && refitLine(part)
    if (!line || !installed || line.series !== installed.series) return { part, rank: -1 }
    const { rank } = line
    if (rank <= installed.rank) return { part, rank, kind: 'related', label: '同系統' }
    const label = line.series.startsWith('gun.') ? '↑ 長砲身' : '↑ 上位型'
    return { part, rank, kind: 'upgrade', label }
  }).sort((a, b) => b.rank - a.rank)
}
