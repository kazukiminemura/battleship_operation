import { starterFunnels } from '../game/data/exhaust'
import { starterSensors } from '../game/data/equipment-series'
import { equipmentProjects, equipmentTreeIds } from '../game/campaign/equipment'
import type { PlayerShipType } from '../game/data/masterdata'
import { starterWeapons } from '../game/data/weapon-catalog'
import { starterMine } from '../game/data/weapon-branches'
import { HLG_PART_BY_ID } from './hlg-system'

type TreeId = typeof equipmentTreeIds[number]
const titles: Record<TreeId, [string, ...string[]]> = {
  artillery: ['主砲', '小口径砲', '中口径砲', '大口径砲', '長砲身化', '超大口径砲'],
  machinegun: ['機銃', '対空機銃'],
  engine: ['機関', '推進機関', '排煙'],
  defense: ['副砲・防空', '副砲・機関砲', '速射砲', '近接防御', '先進砲', '防空ミサイル'],
  torpedo: ['魚雷', '重魚雷・機雷', '酸素魚雷', '誘導魚雷', '特殊弾頭'],
  asw: ['対潜', '爆雷・対潜魚雷', '対潜ロケット・ミサイル'],
  missile: ['ミサイル', '噴進砲', '対艦誘導弾', '長距離攻撃', '垂直発射装置'],
  special: ['特殊兵装', '試作エネルギー砲', '光学兵装', '電磁砲', '粒子兵装', '超兵器砲'],
  systems: ['艦船設備', '艦橋・補助兵装', '射撃管制', '操艦・応急', '自動装填・照準', '電子防御'],
}

const starterParts = new Set([
  ...Object.values(starterWeapons).map(w => 'part.weapon.' + w.id),
  starterMine, ...starterSensors,
  'part.bridge.dd', 'part.boiler.light', 'part.turbine.light', ...starterFunnels,
])

export function isStarterPart(partId: string, _shipType: PlayerShipType) {
  return starterParts.has(partId)
}

export const equipmentByPart = new Map<string, { tree: TreeId; node: string; reward: string; level: string }>()

export const equipmentTrees = equipmentTreeIds.map(id => {
  const [name, ...labels] = titles[id]
  const nodes = equipmentProjects.filter(project => project.tree === id).map((project, i) => {
    const rewards = project.rewards.map(reward => {
      const levels = reward.levels.map(level => ({
        ...level,
        parts: level.partIds.map(partId => {
          const part = HLG_PART_BY_ID[partId]
          if (!part || equipmentByPart.has(partId)) throw new Error('Invalid research part: ' + partId)
          equipmentByPart.set(partId, { tree: id, node: project.id, reward: reward.id, level: level.id })
          return part
        }),
      }))
      return { ...reward, levels, parts: levels.flatMap(level => level.parts) }
    })
    return { ...project, name: labels[i]!, rewards, parts: rewards.flatMap(r => r.parts) }
  })
  return { id, name, nodes }
})

export const gunChoices = equipmentTrees[0]!.nodes.flatMap(node =>
  node.rewards.map(reward => ({ node, reward, level: reward.levels[0]! })))
