import { TICKS_PER_SECOND as second } from './ticker'
import type { CombatState, ShipEntity, WeaponType } from './types'
import { getWeaponConfig, WEAPON_CONFIGS } from './weapon-strategies'

interface Tactics {
  range: (ship: ShipEntity) => number
  role?: 'screen' | 'raider' | 'air-defense'
  dives?: boolean
  wing?: { interval: number; capacity: number; offsets: readonly number[] }
}

// Close inside the firing threshold even when a scenario changes the main weapon.
function standOff(type: WeaponType, ratio: number) {
  return (ship: ShipEntity) => {
    const weapon = ship.weapons.find(w => w.type === type)
    return (weapon ? getWeaponConfig(weapon.id, type) : WEAPON_CONFIGS[type]).maxRange * ratio
  }
}

export const enemyTactics: Record<string, Tactics | undefined> = {
  'hull.enemy.torpedo-boat': { range: standOff('torpedo', .5), role: 'screen' },
  'hull.enemy.missile-boat': { range: standOff('missile', .78) },
  'hull.enemy.frigate': { range: standOff('gun', .65), role: 'screen' },
  'hull.enemy.light-cruiser': { range: standOff('gun', .63), role: 'raider' },
  'hull.enemy.heavy-cruiser': { range: standOff('gun', .74), role: 'raider' },
  'hull.enemy.aa-cruiser': { range: standOff('gun', .7), role: 'air-defense' },
  'hull.enemy.battlecruiser': { range: standOff('gun', .69) },
  'hull.enemy.battleship': { range: standOff('gun', .76) },
  'hull.enemy.super-battleship': { range: standOff('gun', .8) },
  'hull.enemy.light-carrier': { range: () => 2300, wing: { interval: 18, capacity: 2, offsets: [0] } },
  'hull.enemy.carrier': { range: () => 2700, wing: { interval: 16, capacity: 4, offsets: [-12, 12] } },
  'hull.enemy.aviation-battleship': { range: standOff('gun', .76), wing: { interval: 20, capacity: 1, offsets: [0] } },
  'hull.enemy.submarine': { range: standOff('torpedo', .66), role: 'raider', dives: true },
  'hull.enemy.submarine-carrier': { range: standOff('torpedo', .76), dives: true, wing: { interval: 24, capacity: 1, offsets: [0] } },
}

// A shallow dive breaks visual contact but leaves shots already in flight effective.
export function isSubmerged(ship: Pick<ShipEntity, 'templateId'>, state: Pick<CombatState, 'tick' | 'engagementTick' | 'entryPath'>) {
  if (!enemyTactics[ship.templateId]?.dives || state.entryPath?.length) return false
  return (state.tick - (state.engagementTick ?? 0)) % (12 * second) >= 8 * second
}
