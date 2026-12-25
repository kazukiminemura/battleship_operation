import { equipmentTreeIds } from '../game/campaign/equipment'
import type { PlayerShipType } from '../game/data/masterdata'
import { getDefaultLoadout } from '../game/data/weapon-catalog'
import { HLG_PARTS, type HLGPartDefinition } from './hlg-system'

type TreeId = typeof equipmentTreeIds[number]
type Step = 1 | 2 | 3 | 4 | 5
const titles: Record<TreeId, [string, string, string, string, string, string]> = {
  artillery: ['主砲', '小口径砲', '中口径砲', '大口径砲', '長砲身砲', '超大口径砲'],
  defense: ['副砲・防空', '副砲・機関砲', '速射砲', '近接防御', '先進砲', '防空ミサイル'],
  torpedo: ['魚雷', '重魚雷・機雷', '酸素魚雷', '誘導魚雷', '特殊弾頭', '対潜兵装'],
  missile: ['ミサイル', '噴進砲', '対艦誘導弾', '対潜ミサイル技術', '長距離攻撃', '垂直発射装置'],
  special: ['特殊兵装', '試作エネルギー砲', '光学兵装', '電磁砲', '粒子兵装', '超兵器砲'],
  systems: ['艦船設備', '艦橋・探知', '射撃管制', '操艦・応急', '自動装填・照準', '電子防御'],
}

const standard = new Map<PlayerShipType, Set<string>>()
for (const ship of ['destroyer', 'cruiser', 'battleship'] as const) {
  standard.set(ship, new Set(getDefaultLoadout(ship).map(w => 'part.weapon.' + w.id)))
}

// A ship retains its factory weapons. Other compatible classes need the corresponding project.
export function isStarterPart(partId: string, shipType: PlayerShipType) {
  return standard.get(shipType)!.has(partId) || [
    'part.weapon.weapon.gun.127mm.twin', 'part.weapon.weapon.aa.20mm.dd', 'part.weapon.weapon.torpedo.533mm.basic',
  ].includes(partId)
}

function projectFor(part: HLGPartDefinition): [TreeId, Step] | undefined {
  const { partId: id, weaponFamily: family, type } = part
  if (part.category === 'bridge' && !['part.bridge.dd', 'part.bridge.ca', 'part.bridge.bb'].includes(id)) return ['systems', 1]
  if (part.category === 'aux') {
    const key = id.slice('part.aux.'.length)
    if (key === 'radar') return
    if (['sonar', 'radio-sight'].includes(key)) return ['systems', 1]
    if (['fire-delay', 'burst-control', 'ammo-magazine', 'convergence', 'autoload.gamma'].includes(key)) return ['systems', 2]
    if (['thruster', 'steering', 'damage-control', 'flood-control'].includes(key)) return ['systems', 3]
    if (['em-barrier', 'radio-jammer', 'aegis', 'optical-camo'].includes(key)) return ['systems', 5]
    return ['systems', 4]
  }
  if (!type || family === '研究開発' || part.allowedShipClasses.every(ship => isStarterPart(id, ship))) return
  if (family === '光学兵装') return ['special', id.endsWith('.laser') || id.endsWith('.pulse-laser') ? 1 : 2]
  if (family === '粒子兵装') return ['special', 4]
  if (family === '特殊兵装') {
    if (id.endsWith('.coil.small')) return ['special', 1]
    return ['special', /\.(wave|gravity|photon|rail\.ultimate)$/.test(id) ? 5 : 3]
  }
  if (type === 'gun') {
    if (family === '超大口径主砲') return ['artillery', 5]
    if (family === '大口径主砲' || id.includes('406mm')) return ['artillery', 3]
    if (id.endsWith('.l70') || (family === '中口径主砲' && id.endsWith('.l65'))) return ['artillery', 4]
    return ['artillery', family === '中口径主砲' || id.endsWith('.203mm') ? 2 : 1]
  }
  if (type === 'secondary') {
    if (family === '先進砲 AGS' || family === 'ガトリング砲') return ['defense', 4]
    return ['defense', family === '速射砲' || family === 'バルカン砲' || id.includes('pulse.') ? 2 : 1]
  }
  if (type === 'aa' || id.endsWith('.sam.dd')) {
    if (id.includes('.sam.')) return ['defense', 5]
    return ['defense', family === '機関砲' || id.endsWith('.cruiser') ? 1 : 3]
  }
  if (type === 'torpedo') {
    if (family === '酸素魚雷') return ['torpedo', 2]
    if (family === '誘導魚雷') return ['torpedo', 3]
    if (family === '対潜兵装') return ['torpedo', 5]
    return ['torpedo', /\.(special|supersonic|photon|quantum)$/.test(id) ? 4 : 1]
  }
  if (family === '垂直発射装置 VLS' || id.includes('.asw.vls')) return ['missile', 5]
  if (family === '対潜兵装') return ['missile', 3]
  if (family === '噴進砲' || family === '特殊投射兵装') return ['missile', 1]
  return ['missile', /\.(large|cruise\.cl|dimension|antiship\.bb)$/.test(id) ? 4 : 2]
}

export const equipmentTrees = equipmentTreeIds.map(id => {
  const [name, ...labels] = titles[id]
  return { id, name, nodes: labels.map((label, i) => ({
    id: `${id}-${i + 1}`, name: label, parts: [] as HLGPartDefinition[],
  })) }
})

export const equipmentByPart = new Map<string, { tree: TreeId; node: string }>()
for (const part of HLG_PARTS) {
  const project = projectFor(part)
  if (!project) continue
  const [tree, step] = project
  const node = equipmentTrees.find(t => t.id === tree)!.nodes[step - 1]!
  node.parts.push(part)
  equipmentByPart.set(part.partId, { tree, node: node.id })
}
