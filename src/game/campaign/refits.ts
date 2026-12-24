import type { ShipEntity, WeaponType } from '../simulation/types'

interface Refit {
  id: string
  name: string
  detail: string
  durability?: number
  armor?: number
  speed?: number
  turn?: number
  detection?: number
  ammunition?: number
  weaponTypes?: WeaponType[]
  damage?: number
  reload?: number
}

export const refits: readonly Refit[] = [
  { id: 'frame-1', name: '補強船体', detail: '耐久 +6%', durability: .06 },
  { id: 'frame-2', name: '防御船体', detail: '耐久 +10%・装甲 +4', durability: .10, armor: 4 },
  { id: 'frame-3', name: '高速船体', detail: '最高速 +12%', speed: .12 },
  { id: 'frame-4', name: '多層防護船体', detail: '耐久 +16%・装甲 +8', durability: .16, armor: 8 },
  { id: 'frame-5', name: '高速旋回船体', detail: '最高速 +18%・旋回速度 +10%', speed: .18, turn: .10 },

  { id: 'forward-1', name: '見張前艦橋', detail: '夜間索敵 +10%・主砲威力 +4%', detection: .10, weaponTypes: ['gun'], damage: .04 },
  { id: 'forward-2', name: '測距前艦橋', detail: '主砲・副砲威力 +10%', weaponTypes: ['gun', 'secondary'], damage: .10 },
  { id: 'forward-3', name: '電探前艦橋', detail: '夜間索敵 +25%・全兵装威力 +5%', detection: .25, damage: .05 },
  { id: 'forward-4', name: '砲戦前艦橋', detail: '主砲・副砲の威力 +16%・装填速度 +8%', weaponTypes: ['gun', 'secondary'], damage: .16, reload: .08 },
  { id: 'forward-5', name: '広域索敵前艦橋', detail: '夜間索敵 +45%・全兵装威力 +9%', detection: .45, damage: .09 },

  { id: 'aft-1', name: '操舵後艦橋', detail: '旋回速度 +8%', turn: .08 },
  { id: 'aft-2', name: '防空後艦橋', detail: '対空兵装の威力 +15%・装填速度 +10%', weaponTypes: ['aa'], damage: .15, reload: .10 },
  { id: 'aft-3', name: '機動後艦橋', detail: '旋回速度 +15%・最高速 +4%', turn: .15, speed: .04 },
  { id: 'aft-4', name: '迎撃後艦橋', detail: '対空兵装の威力 +25%・装填速度 +20%', weaponTypes: ['aa'], damage: .25, reload: .20 },
  { id: 'aft-5', name: '回避後艦橋', detail: '旋回速度 +25%・最高速 +8%', turn: .25, speed: .08 },

  { id: 'support-1', name: '増設弾薬庫', detail: '全兵装の弾数 +20%', ammunition: .20 },
  { id: 'support-2', name: '給弾補助機', detail: '全兵装の装填速度 +10%', reload: .10 },
  { id: 'support-3', name: '強化弾頭庫', detail: '魚雷・ミサイル系の威力 +15%', weaponTypes: ['torpedo', 'missile'], damage: .15 },
  { id: 'support-4', name: '高速給弾機', detail: '全兵装の装填速度 +18%・弾数 +20%', reload: .18, ammunition: .20 },
  { id: 'support-5', name: '誘導弾管制器', detail: '魚雷・ミサイル系の威力 +25%・装填速度 +15%', weaponTypes: ['torpedo', 'missile'], damage: .25, reload: .15 },
]

// Called once at sortie, after basic research, specialties and recovered equipment.
export function applyRefits(player: ShipEntity, activeIds: readonly string[]): ShipEntity {
  const active = refits.filter(item => activeIds.includes(item.id))
  if (!active.length || player.destroyed) return player
  const bonus = (key: 'durability' | 'armor' | 'speed' | 'turn' | 'detection' | 'ammunition') =>
    active.reduce((sum, item) => sum + (item[key] ?? 0), 0)
  const extraHp = Math.round(player.maxHp * bonus('durability'))
  const ammoRate = bonus('ammunition')
  const weapons = player.weapons.map(weapon => {
    const extraAmmo = Math.round(weapon.maxAmmo * ammoRate)
    let damageRate = weapon.damageRate ?? 1
    let reloadRate = weapon.reloadRate ?? 1
    for (const item of active) {
      if (item.weaponTypes && !item.weaponTypes.includes(weapon.type)) continue
      damageRate += item.damage ?? 0
      reloadRate += item.reload ?? 0
    }
    return {
      ...weapon, damageRate, reloadRate,
      maxAmmo: weapon.maxAmmo + extraAmmo, ammo: weapon.ammo + extraAmmo,
    }
  })
  return {
    ...player, weapons, refits: active.map(item => item.id),
    maxHp: player.maxHp + extraHp, hp: player.hp + extraHp,
    armor: player.armor + bonus('armor'),
    maxSpeed: player.maxSpeed * (1 + bonus('speed')),
    turnRate: player.turnRate * (1 + bonus('turn')),
    detectionRange: player.detectionRange * (1 + bonus('detection')),
  }
}
