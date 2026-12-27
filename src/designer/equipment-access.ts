import { hullById } from '../game/data/hull-catalog'
import { prototypeBatteries } from '../game/data/default-armament'
import { defaultHLGDesign, type HLGDesign } from './hlg-system'
import { weaponModels } from '../game/data/weapon-branches'
import { gunConditions } from '../game/data/gun-research'
import { aaUnlock, hasLevel } from '../game/campaign/equipment'
import { gallerySection } from '../game/data/yamato-aa'
import { isResearched, MAX_LEVEL, researchTracks, type CampaignProgress } from '../game/campaign/progress'
import type { PlayerShipType } from '../game/data/masterdata'
import { equipmentByPart, equipmentTrees, gunChoices, isStarterPart } from './equipment-catalog'

export function neededResearch(partId: string, ship: PlayerShipType, p: CampaignProgress): string | undefined {
  const section = gallerySection(partId)
  if (section) {
    if (!hasLevel(p.equipment, aaUnlock[section])) return '副砲・防空 → 12.7cm 両用砲 ＋ 機銃 → 25mm 三連装機銃'
    return neededResearch(partId.slice(0, -3), ship, p)
  }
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
    return '補助兵装 → ' + level.parts[0]!.name
  }
  if (tree.id === 'engine') {
    const part = level.parts[0]!
    return '艦船設備 → ' + (part.category === 'funnel' ? '煙突' : '機関') + ' → ' + part.name
  }
  const mark = level.mark
  return tree.name + ' → ' + node.name + ' → ' + reward.name + (reward.levels.length > 1 ? ' ' + mark : '')
}

// The factory allowance travels with this hull, never with the research tree.
// Count mounts as well as tubes so a player cannot split one turret into two.
export function designResearchLocks(design: HLGDesign, progress: CampaignProgress, standard?: HLGDesign) {
  const hull = hullById.get(design.hullTemplateId)
  const allowance = hull && prototypeBatteries[hull.templateId]
    ? (standard?.hullTemplateId === hull.templateId ? standard : defaultHLGDesign(hull)).components : []
  return [...new Set(design.components.map(c => c.partId))].flatMap(id => {
    const requirement = neededResearch(id, design.shipClass, progress)
    if (!requirement) return []
    const supplied = allowance.filter(c => c.partId === id)
    const installed = design.components.filter(c => c.partId === id)
    if (installed.length <= supplied.length && installed.every(c => (c.barrels ?? 1) <= (supplied[0]?.barrels ?? 1))) return []
    return [{ id, requirement }]
  })
}
