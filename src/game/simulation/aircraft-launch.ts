import { gradedFirepower } from '../data/enemy-classes'
import { airfield, airfieldPoint, airfieldAxes } from '../data/airfield'
import { FIRST_AIR_STAGE } from '../data/coastal-battery'
import { enemyTactics, isSubmerged, type DeckSlot } from './enemy-tactics'
import { activeFlagship, type AircraftEntity, type CombatState, type ShipEntity } from './types'
import { TICKS_PER_SECOND } from './ticker'

type Airframe = NonNullable<AircraftEntity['airframe']>

export function sortie(id: string, homeId: string, bornTick: number, x: number, y: number, angle: number, airframe: Airframe, hpRate = 1): AircraftEntity {
  const hp = Math.round(28 * hpRate)
  return {
    kind: 'aircraft', id, homeId, bornTick, airframe, pos: { x, y, z: 0 },
    vel: { x: 0, y: 0, z: 0 }, angle,
    hp, maxHp: hp, team: 'enemy', destroyed: false, phase: 'takeoff',
  }
}

function airborneCount(state: CombatState, homeId: string): number {
  let count = 0
  for (const e of state.entities.values()) {
    if (e.kind === 'aircraft' && e.homeId === homeId && !e.destroyed) count++
  }
  return count
}

function registerLaunch(next: CombatState, plane: AircraftEntity): void {
  next.entities.set(plane.id, plane)
  next.eventLog.push({
    tick: next.tick, type: 'entity.spawned', sourceId: plane.homeId, targetId: plane.id, position: { ...plane.pos },
  })
}

export function launchCarrierWing(state: CombatState, ship: ShipEntity, capacity: number, offsets: readonly number[]): CombatState {
  const player = activeFlagship(state)
  if (!player) return state
  capacity -= airborneCount(state, ship.id)
  if (capacity <= 0) return state
  const next = { ...state, entities: new Map(state.entities), eventLog: [...state.eventLog] }
  launchFromDeck(next, ship, capacity, offsets.map(offset => [offset, offset <= 0 ? 'attacker' : 'fighter']))
  return next
}

function launchFromDeck(state: CombatState, ship: ShipEntity, capacity: number, deck: readonly DeckSlot[]): void {
  const c = Math.cos(ship.angle), s = Math.sin(ship.angle)
  for (const [offset, airframe] of deck) {
    if (!capacity) break
    const id = `aircraft:${ship.id}:${state.tick}:${offset}`
    if (state.entities.has(id)) continue
    const x = ship.pos.x - 80 * c - offset * s
    const y = ship.pos.y - 80 * s + offset * c
    const model = airframe === 'rocket' && state.stage >= 40 ? 'naval-jet' : airframe
    const plane = sortie(id, ship.id, state.tick, x, y, ship.angle, model, state.enemyModifiers?.hp)
    plane.payloadRate = gradedFirepower(state.stage, ship.templateId)
    registerLaunch(state, plane)
    capacity--
  }
}

const bomberRotation = ['bomber', 'heavy', 'bomber', 'gull', 'twin'] as const
const warbirdRotation = ['twin', 'gull', 'heavy', 'bomber'] as const
const strikeRotation = ['bomber', 'heavy', 'rocket', 'dive', 'torpedo'] as const
const jetRotation = ['flying-wing', 'strike-jet', 'naval-jet', 'rocket', 'torpedo'] as const

function runwayRotation(stage: number) {
  if (stage >= 40 && stage !== 50) return jetRotation
  if (stage >= 38) return strikeRotation
  return stage % 2 === 0 ? warbirdRotation : bomberRotation
}

function launchFromAirfields(state: CombatState, elapsed: number): void {
  const interval = 18 * TICKS_PER_SECOND
  if (elapsed % interval !== 90) return
  for (const base of state.entities.values()) {
    if (base.kind !== 'building' || base.destroyed || !base.templateId.includes('airfield')) continue
    if (airborneCount(state, base.id) >= 3) continue
    const id = `aircraft:${base.id}:${state.tick}`
    if (state.entities.has(id)) continue
    const [x, y] = airfieldPoint(base, -airfield.threshold, 0)
    const [fx, fy] = airfieldAxes(base, 1, 0)
    const rotation = runwayRotation(state.stage)
    const airframe = rotation[Math.floor(elapsed / interval) % rotation.length]!
    const plane = sortie(id, base.id, state.tick, x, y, Math.atan2(fy, fx), airframe, state.enemyModifiers?.hp)
    registerLaunch(state, plane)
  }
}

// Own the next tick's collections so all waves and subsequent flight updates share one copy.
export function launchScheduledAircraft(state: CombatState, entities = new Map(state.entities)): CombatState {
  const next = { ...state, entities, eventLog: [...state.eventLog] }
  if (state.stage < FIRST_AIR_STAGE) return next
  const elapsed = state.tick - (state.engagementTick ?? 0)
  const sortieTime = elapsed / TICKS_PER_SECOND - 5
  if (!state.entryPath?.length && sortieTime >= 0 && Number.isInteger(sortieTime)) {
    for (const ship of state.entities.values()) {
      if (ship.kind !== 'ship' || ship.team !== 'enemy' || ship.destroyed || ship.hp <= 0) continue
      const wing = enemyTactics[ship.templateId]?.wing
      if (wing && sortieTime % wing.interval === 0 && !isSubmerged(ship, state)) {
        const available = wing.capacity - airborneCount(next, ship.id)
        if (available > 0) launchFromDeck(next, ship, available, wing.deck)
      }
    }
  }
  launchFromAirfields(next, elapsed)
  return next
}
