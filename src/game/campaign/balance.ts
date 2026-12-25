import type { ShipEntity } from '../simulation/types'

// Patrols grow tougher as research and escorts become affordable. Keep
// boss reloads under the control of the superweapon phase transitions.
function patrol(stage: number) {
  if (stage <= 2) return { hp: stage === 1 ? .78 : .92, reload: stage === 1 ? .55 : .8 }
  if (stage <= 5) return { hp: 1, reload: .95 }
  if (stage <= 9) return { hp: 1.12, reload: 1.05 }
  if (stage <= 14) return { hp: 1.18, reload: 1.1 }
  if (stage <= 19) return { hp: 1.26, reload: 1.15 }
  if (stage <= 24) return { hp: 1.15, reload: 1.05 }
  return { hp: 1.2, reload: 1.1 }
}

export function fortifiedCruisers(stage: number) {
  return stage >= 11 && stage <= 19
}

export function balanceEnemy(ship: ShipEntity, stage: number, laps: number, firepower: number): ShipEntity {
  const flagship = ship.templateId === 'hull.enemy.boss.dreadnought'
  const group = patrol(stage)
  const flagshipHp = stage === 10 ? .8 : stage === 20 ? .9 : stage === 30 ? 1.05 : .8 + (stage - 21) * .025
  // Second-lap reef channel has its own full-strength formation.
  const training = stage <= 2 && laps > 0
  const hp = Math.round(ship.maxHp * (training ? 1 : flagship ? flagshipHp : group.hp) * (1 + Math.min(laps, 5) * .2))
  const weapons = ship.weapons.map(w => ({
    ...w,
    ...(fortifiedCruisers(stage) && ship.templateId === 'hull.cruiser.basic' && w.type === 'gun'
      ? { id: 'weapon.gun.203mm', name: '20.3cm 重砲' } : {}),
    damageRate: (w.damageRate ?? 1) * firepower,
    reloadRate: flagship || training ? w.reloadRate : (w.reloadRate ?? 1) * group.reload,
  }))
  return { ...ship, hp, maxHp: hp, weapons }
}
