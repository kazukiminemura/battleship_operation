import { gradedRange } from '../data/enemy-classes'
import type { ShipEntity } from '../simulation/types'

// Patrols grow tougher as research and escorts become affordable. Keep
// boss reloads under the control of the superweapon phase transitions.
function patrol(stage: number) {
  if (stage <= 2) return { hp: stage === 1 ? .78 : .92, reload: stage === 1 ? .55 : .8 }
  if (stage <= 5) return { hp: 1, reload: .95 }
  // New hulls and grades already increase armour and salvo weight. Avoid
  // stacking a second jump in rate of fire at the start of the return route.
  if (stage <= 10) return { hp: 1.1, reload: 1.05 }
  if (stage <= 15) return { hp: 1.15, reload: 1.1 }
  if (stage <= 20) return { hp: 1.2, reload: 1.15 }
  if (stage <= 30) return { hp: 1.25, reload: 1.25 }
  if (stage <= 40) return { hp: 1.35, reload: 1.4 }
  if (stage <= 50) return { hp: 1.45, reload: 1.55 }
  return { hp: 1.55, reload: 1.7 }
}

export function fortifiedCruisers(stage: number) {
  return stage >= 11 && stage <= 60 && stage !== 20
}

export function balanceEnemy(ship: ShipEntity, stage: number, laps: number, firepower: number): ShipEntity {
  const flagship = ship.templateId === 'hull.enemy.boss.dreadnought'
  const group = patrol(stage)
  const flagshipHp = stage === 10 ? .7 : stage === 20 ? .85 : stage >= 30 ? .95 + (stage - 30) * .01 : .6 + (stage - 21) * .035
  // Second-lap reef channel has its own full-strength formation.
  const training = stage <= 2 && laps > 0
  const hp = Math.round(ship.maxHp * (training ? 1 : flagship ? flagshipHp : group.hp) * (1 + Math.min(laps, 5) * .2))
  const heavy = fortifiedCruisers(stage) && ship.templateId === 'hull.cruiser.basic'
  // Alternate missile and torpedo ships until the return voyage.
  const missiles = heavy && (stage > 30 || Number(ship.id.split('.').pop()) % 2 === 1)
  // Heavy shells punish sustained exposure. Missiles and torpedoes retain
  // their original damage so one salvo does not erase a retreating fleet.
  const shellPower = stage >= 41 ? 1.7 : stage >= 31 ? 1.5 : stage >= 21 ? 1.2 : 1
  const weapons = ship.weapons.map(w => ({
    ...w,
    ...(heavy && w.type === 'gun'
      ? { id: 'weapon.gun.203mm.patrol', name: '20.3cm 重砲' } : {}),
    ...(missiles && w.type === 'torpedo'
      ? { id: 'weapon.missile.cruise.cl', name: '巡航ミサイル', type: 'missile' as const } : {}),
    damageRate: (w.damageRate ?? 1) * firepower * (heavy && w.type === 'gun' ? shellPower : 1),
    reloadRate: flagship || training ? w.reloadRate : (w.reloadRate ?? 1) * group.reload,
  }))
  return { ...ship, detectionRange: missiles ? gradedRange(3200, stage, ship.templateId) : ship.detectionRange, hp, maxHp: hp, weapons }
}
