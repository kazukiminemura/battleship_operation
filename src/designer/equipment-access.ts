import { isResearched, researchTracks, type CampaignProgress } from '../game/campaign/progress'
import type { PlayerShipType } from '../game/data/masterdata'
import { equipmentByPart, equipmentTrees, isStarterPart } from './equipment-catalog'

export function neededResearch(partId: string, ship: PlayerShipType, p: CampaignProgress): string | undefined {
  if (!isResearched(partId, p)) {
    return '基礎研究 → ' + researchTracks.find(t => t.partId === partId)!.name + ' Lv.2'
  }
  const project = equipmentByPart.get(partId)
  if (!project || p.equipment.includes(project.node) || isStarterPart(partId, ship)) return
  const tree = equipmentTrees.find(t => t.id === project.tree)!
  return tree.name + ' → ' + tree.nodes.find(n => n.id === project.node)!.name
}
