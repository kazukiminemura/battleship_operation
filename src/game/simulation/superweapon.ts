import { launchCarrierWing } from './aircraft-launch'
import { FIRST_AIR_STAGE } from '../data/coastal-battery'
import { FLAGSHIP_ID } from './mission'
import { TICKS_PER_SECOND } from './ticker'
import type { CombatState, ShipEntity, WeaponType } from './types'

type Mode = 'dash' | 'recover' | 'launch' | 'grounded' | 'missile' | 'gun' | 'torpedo'

export function superweaponMode(stage: number, hpRatio: number, tick: number, broken?: ShipEntity['brokenSection']): Mode | undefined {
  if (hpRatio <= 0) return undefined
  if (stage === 10 || stage === 40) {
    if (broken === '機関') return 'recover'
    if (stage === 40 && hpRatio <= .45) return 'torpedo'
    return tick % (12 * TICKS_PER_SECOND) < 8 * TICKS_PER_SECOND ? 'dash' : 'recover'
  }
  if (stage === 20 || stage === 50) {
    if (stage >= FIRST_AIR_STAGE && hpRatio > .5 && broken !== '飛行甲板') return 'launch'
    return stage === 50 && hpRatio <= .5 ? 'missile' : 'grounded'
  }
  if (stage === 60 && hpRatio > .8) return 'launch'
  if (stage === 30 || stage === 60) {
    if (hpRatio > (stage === 60 ? .55 : .7) && broken !== '誘導弾発射機') return 'missile'
    return hpRatio > .35 ? 'gun' : 'torpedo'
  }
  return undefined
}

interface Profile {
  range: number
  maxSpeed: number
  turnRate: number
  armor: number
  reload: Partial<Record<WeaponType, number>>
}

// Distances are inside the corresponding weapon's AI firing threshold.
const profiles: Record<Mode, Profile> = {
  dash:     { range:  900, maxSpeed: 7.6, turnRate: .039, armor: 55,  reload: { torpedo: 5 } },
  recover:  { range: 2200, maxSpeed: 1.2, turnRate: .025, armor: 55,  reload: { torpedo: 5 } },
  launch:   { range: 2550, maxSpeed: 2.4, turnRate: .018, armor: 65,  reload: { gun: .7 } },
  grounded: { range: 1650, maxSpeed: 1.8, turnRate: .015, armor: 65,  reload: { gun: .7 } },
  missile:  { range: 2480, maxSpeed: 1.6, turnRate: .012, armor: 140, reload: { missile: 5 } },
  gun:      { range: 1650, maxSpeed: 2.4, turnRate: .018, armor: 80,  reload: { gun: 1.8 } },
  torpedo:  { range:  850, maxSpeed: 3.5, turnRate: .023, armor: 30,  reload: { secondary: 2, torpedo: 15, gun: .6 } },
}

export function superweaponRange(ship: ShipEntity, state: CombatState): number | undefined {
  if (ship.id !== FLAGSHIP_ID) return undefined
  const mode = superweaponMode(state.stage, ship.hp / ship.maxHp, state.tick - (state.engagementTick ?? 0), ship.brokenSection)
  return mode && profiles[mode].range
}

// Both campaigns share the same hull. Scale the encounter, not its template.
export const superweaponScale: Readonly<Partial<Record<number, number>>> = { 10: 1.5, 20: 1.75, 30: 2, 40: 2, 50: 2.5, 60: 3 }

function configure(state: CombatState, ship: ShipEntity, mode: Mode): CombatState {
  const { maxSpeed: baseSpeed, turnRate, armor, reload } = profiles[mode]
  const maxSpeed = baseSpeed * (state.enemyModifiers?.speed ?? 1)
  const superweapon = state.stage % 30 === 10 ? '疾風' : state.stage % 30 === 20 ? '天蓋' : '大和城'
  const rate = (type: WeaponType) => reload[type] ?? 1
  if (ship.superweapon === superweapon && ship.maxSpeed === maxSpeed && ship.turnRate === turnRate && ship.armor === armor &&
      ship.weapons.every(w => w.reloadRate === rate(w.type))) return state
  const entities = new Map(state.entities)
  // Preserve damage, ammunition and ongoing reloads across transitions.
  const weapons = ship.weapons.map(w => ({ ...w, reloadRate: rate(w.type) }))
  entities.set(ship.id, { ...ship, superweapon, maxSpeed, turnRate, armor, weapons })
  return { ...state, entities }
}

function update(state: CombatState, allowLaunch: boolean): CombatState {
  const ship = state.entities.get(FLAGSHIP_ID)
  if (state.missionResult !== 'none' || ship?.kind !== 'ship' || ship.team !== 'enemy' || ship.destroyed) return state
  const elapsed = state.tick - (state.engagementTick ?? 0)
  const mode = superweaponMode(state.stage, ship.hp / ship.maxHp, elapsed, ship.brokenSection)
  if (!mode) return state
  const next = configure(state, ship, mode)
  if (allowLaunch && mode === 'launch' && elapsed % (12 * TICKS_PER_SECOND) === 3 * TICKS_PER_SECOND) {
    return launchCarrierWing(next, ship, 4, [-26, 26])
  }
  return next
}

export function equipSuperweapon(state: CombatState): CombatState {
  return update(state, false)
}

export function stepSuperweapon(state: CombatState): CombatState {
  return update(state, true)
}
