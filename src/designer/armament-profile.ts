import { LIGHT_CRUISER_ID } from '../game/data/default-armament'
import type { HullCatalogEntry } from '../game/data/hull-catalog'

type Role = 'gun' | 'torpedo' | 'aa'
export interface ArmamentProfile {
  reserve: number
  priority: Role[]
  // Further pairs to try after the first pair of the primary weapon.
  support: Role[]
  starterLimit?: Partial<Record<Role, number>>
  secondary: number
  // Longitudinal positions are fractions of ship length from the bow.
  gunStart: number
  torpedoes: number[]
  aa: number[]
  flightDeck?: 'full' | 'aft'
}

const profiles: Record<string, ArmamentProfile> = {
  駆逐艦: {
    reserve: .22, priority: ['torpedo', 'aa', 'gun'], support: ['aa', 'gun'], secondary: 0,
    gunStart: .10, torpedoes: [.32, .72], aa: [.32, .52, .72],
  },
  軽巡洋艦: {
    reserve: .26, priority: ['torpedo', 'gun', 'aa'], support: ['torpedo', 'gun', 'aa'], secondary: 2,
    starterLimit: { gun: 2 },
    gunStart: .14, torpedoes: [.60, .39, .72], aa: [.27, .50, .78],
  },
  重巡洋艦: {
    reserve: .28, priority: ['gun', 'aa', 'torpedo'], support: ['gun', 'aa'], secondary: 2,
    gunStart: .12, torpedoes: [.66, .38], aa: [.32, .52, .70],
  },
  戦艦: {
    reserve: .30, priority: ['gun', 'aa'], support: ['gun', 'aa', 'aa'], secondary: 4,
    gunStart: .10, torpedoes: [.67], aa: [.32, .45, .58, .72],
  },
  空母: {
    reserve: .18, priority: ['aa'], support: ['aa', 'aa'], secondary: 0,
    gunStart: .18, torpedoes: [.36], aa: [.20, .38, .56, .74, .84], flightDeck: 'full',
  },
  航空戦艦: {
    reserve: .28, priority: ['gun', 'aa'], support: ['aa'], secondary: 2,
    gunStart: .12, torpedoes: [.37], aa: [.24, .40, .54], flightDeck: 'aft',
  },
  潜水艦: {
    reserve: .18, priority: ['torpedo', 'gun', 'aa'], support: ['torpedo', 'torpedo'], secondary: 0,
    starterLimit: { gun: 1, aa: 2 },
    gunStart: .30, torpedoes: [.16, .84, .25, .75], aa: [.44, .56],
  },
  潜水空母: {
    reserve: .20, priority: ['torpedo', 'aa'], support: ['torpedo', 'aa'], secondary: 0,
    starterLimit: { aa: 2 },
    gunStart: .22, torpedoes: [.18, .29, .40], aa: [.34, .48], flightDeck: 'aft',
  },
}

export function armamentProfile(hull: HullCatalogEntry) {
  const family = hull.national?.family ?? (hull.shipType === 'destroyer' ? '駆逐艦'
    : hull.shipType === 'battleship' ? '戦艦' : hull.templateId === LIGHT_CRUISER_ID ? '軽巡洋艦' : '重巡洋艦')
  return profiles[family]!
}
