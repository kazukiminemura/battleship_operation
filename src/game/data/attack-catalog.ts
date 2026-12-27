import type { WeaponType } from '../simulation/types'
import { STATIC_DATA } from './masterdata'
import { displayWeaponName } from './weapon-names'
import { WEAPON_SHOP } from './weapon-shop'
import { galleryGuns } from './yamato-aa'

export type Attack = { id: string; name: string; type: WeaponType; group: string }

const groups: Record<WeaponType, string> = {
  gun: '主砲', secondary: '副砲', aa: '対空砲・機銃', torpedo: '魚雷', missile: 'ミサイル',
}

function groupFor({ id, type, family }: { id: string; type: WeaponType; family?: string }) {
  if (id.includes('.laser') || id.includes('.pulse-laser')) return 'レーザー'
  if (id.includes('.rail') || id.includes('.coil.') || id === 'weapon.gun.research.flash') return 'レールガン'
  if (id.includes('.sam.')) return '防空ミサイル'
  if (family === '機雷兵装') return '機雷'
  if (family === '爆雷' || family === '対潜兵装' || family === '噴進砲' || family === '囮発射機') return family
  if (family === '特殊投射兵装' || family === '特殊兵装' || family === '光学兵装' || family === '粒子兵装') return '特殊兵装'
  return groups[type]
}

// Some attacks are emitted by the simulation without occupying a ship's weapon slot.
const additional: Attack[] = [
  { id: galleryGuns.twin.id, name: '大和型 12.7cm連装高角砲', type: 'aa', group: groups.aa },
  { id: galleryGuns.triple.id, name: '大和型 25mm三連装機銃', type: 'aa', group: groups.aa },
  { id: 'weapon.gun.203mm.patrol', name: '20.3cm 重砲（哨戒艦）', type: 'gun', group: groups.gun },
  { id: 'weapon.gun.coastal', name: '沿岸砲', type: 'gun', group: '沿岸砲' },
  { id: 'weapon.aircraft.bomb', name: '航空爆弾', type: 'gun', group: '航空爆弾' },
]

// Prefer the development name for IDs shared by several mounts, ships or shore batteries.
const byId = new Map<string, Attack>()
for (const weapon of [...WEAPON_SHOP, ...Object.values(STATIC_DATA.ships).flatMap(ship => ship.weapons)]) {
  const { id, type, name } = weapon
  if (!byId.has(id)) byId.set(id, { id, name: name ?? displayWeaponName(id), type, group: groupFor(weapon) })
}
for (const weapon of additional) byId.set(weapon.id, weapon)

export const attackCatalog = [...byId.values()]
