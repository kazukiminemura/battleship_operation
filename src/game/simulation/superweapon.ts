import { sortie } from './aircraft'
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
    if (hpRatio > .5 && broken !== '飛行甲板') return 'launch'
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

function configure(state: CombatState, ship: ShipEntity, mode: Mode): CombatState {
  const { maxSpeed, turnRate, armor, reload } = profiles[mode]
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

function launchPair(state: CombatState, ship: ShipEntity): CombatState {
  const player = state.entities.get('ship.player')
  if (player?.kind !== 'ship' || player.destroyed) return state
  let capacity = 4
  for (const e of state.entities.values()) {
    if (e.kind === 'aircraft' && e.homeId === ship.id && !e.destroyed) capacity--
  }
  if (capacity <= 0) return state
  const entities = new Map(state.entities)
  const eventLog = [...state.eventLog]
  const c = Math.cos(ship.angle), s = Math.sin(ship.angle)
  for (const offset of [-26, 26]) {
    if (!capacity) break
    const id = `aircraft:${ship.id}:${state.tick}:${offset}`
    if (entities.has(id)) continue
    const x = ship.pos.x - 80 * c - offset * s
    const y = ship.pos.y - 80 * s + offset * c
    const plane = sortie(id, ship.id, state.tick, x, y, ship.angle, offset < 0 ? 'attacker' : 'fighter')
    entities.set(id, plane)
    eventLog.push({ tick: state.tick, type: 'entity.spawned', sourceId: ship.id, targetId: id, position: { ...plane.pos } })
    capacity--
  }
  return { ...state, entities, eventLog }
}

function update(state: CombatState, allowLaunch: boolean): CombatState {
  const ship = state.entities.get(FLAGSHIP_ID)
  if (state.missionResult !== 'none' || ship?.kind !== 'ship' || ship.team !== 'enemy' || ship.destroyed) return state
  const elapsed = state.tick - (state.engagementTick ?? 0)
  const mode = superweaponMode(state.stage, ship.hp / ship.maxHp, elapsed, ship.brokenSection)
  if (!mode) return state
  const next = configure(state, ship, mode)
  if (allowLaunch && mode === 'launch' && elapsed % (12 * TICKS_PER_SECOND) === 3 * TICKS_PER_SECOND) {
    return launchPair(next, ship)
  }
  return next
}

export function equipSuperweapon(state: CombatState): CombatState {
  return update(state, false)
}

export function stepSuperweapon(state: CombatState): CombatState {
  return update(state, true)
}
