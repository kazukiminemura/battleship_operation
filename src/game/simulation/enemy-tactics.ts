import type { ShipEntity, WeaponType } from './types'
import { getWeaponConfig, WEAPON_CONFIGS } from './weapon-strategies'
export { isSubmerged } from './anti-submarine'

interface Tactics {
  range: (ship: ShipEntity) => number
  role?: 'screen' | 'raider' | 'air-defense'
  wing?: { interval: number; capacity: number; offsets: readonly number[] }
}

// Close inside the firing threshold even when a scenario changes the main weapon.
function standOff(type: WeaponType, ratio: number) {
  return (ship: ShipEntity) => {
    const weapon = ship.weapons.find(w => w.type === type)
    const range = (weapon ? getWeaponConfig(weapon.id, type) : WEAPON_CONFIGS[type]).maxRange
    // Engage at maximum range, then close to a distance where salvos can land.
    const approach = type === 'torpedo' ? 1200 : type === 'missile' ? 3200 : 6000
    return Math.min(range, approach) * ratio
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
  'hull.enemy.submarine': { range: standOff('torpedo', .66), role: 'raider' },
  'hull.enemy.submarine-carrier': { range: standOff('torpedo', .76), wing: { interval: 24, capacity: 1, offsets: [0] } },
}
