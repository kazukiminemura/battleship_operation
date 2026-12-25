import { weaponModels } from '../game/data/weapon-branches'
import { gunConditions } from '../game/data/gun-research'
import { hasLevel } from '../game/campaign/equipment'
import { isResearched, MAX_LEVEL, researchTracks, type CampaignProgress } from '../game/campaign/progress'
import type { PlayerShipType } from '../game/data/masterdata'
import { equipmentByPart, equipmentTrees, gunChoices, isStarterPart } from './equipment-catalog'

export function neededResearch(partId: string, ship: PlayerShipType, p: CampaignProgress): string | undefined {
  if (!isResearched(partId, p)) {
    return '基礎研究 → ' + researchTracks.find(t => t.partId === partId)!.name + ' Lv.' + MAX_LEVEL
  }
  const project = equipmentByPart.get(partId)
  if (!project || isStarterPart(partId, ship)) return
  const gun = gunConditions.get(partId)
  if (gun) {
    const missing = [...new Set([gun.bore, gun.length])].filter(id => !hasLevel(p.equipment, id))
    if (!missing.length) return
    return '主砲 → ' + missing.map(id => {
      const { node, reward } = gunChoices.find(c => c.level.id === id)!
      return node.name + ' → ' + reward.name
    }).join(' ＋ ')
  }
  if (hasLevel(p.equipment, project.level)) return
  const tree = equipmentTrees.find(t => t.id === project.tree)!
  const model = weaponModels.get(partId)
  if (model) return [tree.name, model.group, model.name, model.mark].join(' → ')
  const node = tree.nodes.find(n => n.id === project.node)!
  const reward = node.rewards.find(r => r.id === project.reward)!
  const level = reward.levels.find(level => level.id === project.level)!
  if (partId.startsWith('part.bridge.')) return tree.name + ' → ' + reward.name + ' → ' + level.parts[0]!.name
  if (partId.startsWith('part.aux.')) {
    return tree.name + ' → 補助兵装 → ' + level.parts[0]!.name
  }
  const mark = level.mark
  return tree.name + ' → ' + node.name + ' → ' + reward.name + (reward.levels.length > 1 ? ' ' + mark : '')
}
