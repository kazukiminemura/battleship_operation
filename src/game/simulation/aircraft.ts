import { airfield, airfieldPoint, airfieldAxes } from '../data/airfield'
import { FIRST_AIR_STAGE } from '../data/coastal-battery'
import { enemyTactics, isSubmerged } from './enemy-tactics'
import type { AircraftEntity, CombatState, ProjectileEntity, ShipEntity } from './types'
import { TICKS_PER_SECOND } from './ticker'
import { isOnLand } from './movement'

type Airframe = NonNullable<AircraftEntity['airframe']>

// World units and radians per tick. Keep similar turning radii within each pair.
const flightProfiles: Record<Airframe, { speed: number, turnRate: number }> = {
  bomber:   { speed: 8, turnRate: .035 },
  heavy:    { speed: 7, turnRate: .031 },
  attacker: { speed: 12, turnRate: .075 },
  fighter:  { speed: 13, turnRate: .085 },
}

export function sortie(id: string, homeId: string, bornTick: number, x: number, y: number, angle: number, airframe: Airframe, hpRate = 1): AircraftEntity {
  const hp = Math.round(28 * hpRate)
  return {
    kind: 'aircraft', id, homeId, bornTick, airframe, pos: { x, y, z: 0 },
    vel: { x: 0, y: 0, z: 0 }, angle,
    hp, maxHp: hp, team: 'enemy', destroyed: false, phase: 'takeoff',
  }
}

export function launchCarrierWing(state: CombatState, ship: ShipEntity, capacity: number, offsets: readonly number[]): CombatState {
  const player = state.entities.get('ship.player')
  if (player?.kind !== 'ship' || player.destroyed) return state
  for (const e of state.entities.values()) {
    if (e.kind === 'aircraft' && e.homeId === ship.id && !e.destroyed) capacity--
  }
  if (capacity <= 0) return state
  const entities = new Map(state.entities)
  const eventLog = [...state.eventLog]
  const c = Math.cos(ship.angle), s = Math.sin(ship.angle)
  for (const offset of offsets) {
    if (!capacity) break
    const id = `aircraft:${ship.id}:${state.tick}:${offset}`
    if (entities.has(id)) continue
    const x = ship.pos.x - 80 * c - offset * s
    const y = ship.pos.y - 80 * s + offset * c
    const plane = sortie(id, ship.id, state.tick, x, y, ship.angle, offset <= 0 ? 'attacker' : 'fighter', state.enemyModifiers?.hp)
    entities.set(id, plane)
    eventLog.push({ tick: state.tick, type: 'entity.spawned', sourceId: ship.id, targetId: id, position: { ...plane.pos } })
    capacity--
  }
  return { ...state, entities, eventLog }
}

export function stepAircraft(state: CombatState): CombatState {
  if (state.missionResult !== 'none') return state
  const player = state.entities.get('ship.player')
  if (player?.kind !== 'ship' || player.destroyed) return state
  const interval = 18 * TICKS_PER_SECOND
  const elapsed = state.tick - (state.engagementTick ?? 0)
  const sortieTime = elapsed / TICKS_PER_SECOND - 5
  if (state.stage >= FIRST_AIR_STAGE && !state.entryPath?.length && sortieTime >= 0 && Number.isInteger(sortieTime)) {
    for (const ship of state.entities.values()) {
      if (ship.kind !== 'ship' || ship.team !== 'enemy' || ship.destroyed || ship.hp <= 0) continue
      const wing = enemyTactics[ship.templateId]?.wing
      if (wing && sortieTime % wing.interval === 0 && !isSubmerged(ship, state)) {
        state = launchCarrierWing(state, ship, wing.capacity, wing.offsets)
      }
    }
  }
  const entities = new Map(state.entities)
  const events = [...state.eventLog]
  const launchWindow = state.stage >= FIRST_AIR_STAGE && elapsed % interval === 90
  for (const base of launchWindow ? state.entities.values() : []) {
    if (base.kind !== 'building' || base.destroyed || !base.templateId.includes('airfield')) continue
    const airborne = [...entities.values()].filter(e => e.kind === 'aircraft' && e.homeId === base.id && !e.destroyed).length
    if (airborne >= 3) continue
    const id = `aircraft:${base.id}:${state.tick}`
    if (entities.has(id)) continue
    const [x, y] = airfieldPoint(base, -airfield.threshold, 0)
    const [fx, fy] = airfieldAxes(base, 1, 0)
    const airframe = Math.floor(elapsed / interval) % 2 === 0 ? 'bomber' : 'heavy'
    const plane = sortie(id, base.id, state.tick, x, y, Math.atan2(fy, fx), airframe, state.enemyModifiers?.hp)
    entities.set(id, plane)
    events.push({ tick: state.tick, type: 'entity.spawned', sourceId: base.id, targetId: id, position: { ...plane.pos } })
  }
  for (const entity of entities.values()) {
    if (entity.kind !== 'aircraft') continue
    if (entity.phase === 'crashed') {
      if (state.tick - (entity.impactTick ?? state.tick) >= 2 * TICKS_PER_SECOND) entities.delete(entity.id)
      continue
    }
    if (entity.phase === 'crashing') {
      // Destroyed aircraft remain visible, but cannot attack, return or be targeted.
      const angle = entity.angle + .025
      const speed = Math.hypot(entity.vel.x, entity.vel.y) * .995
      const vel = { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed, z: entity.vel.z - .12 }
      const pos = { x: entity.pos.x + vel.x, y: entity.pos.y + vel.y, z: Math.max(0, entity.pos.z + vel.z) }
      entities.set(entity.id, { ...entity, angle, vel, pos,
        ...(pos.z === 0 ? { phase: 'crashed', impactTick: state.tick, impactOnLand: isOnLand(pos.x, pos.y, state.mapObstacles), vel: { x: 0, y: 0, z: 0 } } : {}),
      })
      continue
    }
    if (entity.destroyed || state.tick - entity.bornTick > 90 * TICKS_PER_SECOND) { entities.delete(entity.id); continue }
    const plane = { ...entity, pos: { ...entity.pos }, vel: { ...entity.vel } }
    const home = entities.get(plane.homeId)
    const age = state.tick - plane.bornTick
    const carrier = home?.kind === 'ship'
    const profile = flightProfiles[plane.airframe ?? (carrier ? 'attacker' : 'bomber')]
    const speedRate = state.enemyModifiers?.speed ?? 1
    if (plane.phase === 'takeoff') {
      const speed = Math.min(profile.speed, carrier ? 2 + age * .3 : 1.2 + age * .12) * speedRate
      plane.vel.x = speed * Math.cos(plane.angle)
      plane.vel.y = speed * Math.sin(plane.angle)
      plane.pos.x += plane.vel.x
      plane.pos.y += plane.vel.y
      const roll = carrier ? 22 : 50
      plane.pos.z = Math.min(150, Math.max(0, age - roll) * 6)
      if (age >= roll + 25) plane.phase = 'attack'
    } else {
      const target = plane.phase === 'attack' ? player.pos : carrier || home?.kind === 'building' ? home.pos : { x: plane.pos.x + 2000, y: plane.pos.y }
      const dx = target.x - plane.pos.x, dy = target.y - plane.pos.y
      const distance = Math.hypot(dx, dy)
      const desired = Math.atan2(dy, dx)
      const turn = Math.atan2(Math.sin(desired - plane.angle), Math.cos(desired - plane.angle))
      const { turnRate } = profile
      const speed = profile.speed * speedRate
      plane.angle += Math.max(-turnRate, Math.min(turnRate, turn))
      plane.vel = { x: Math.cos(plane.angle) * speed, y: Math.sin(plane.angle) * speed, z: 0 }
      plane.pos.x += plane.vel.x
      plane.pos.y += plane.vel.y
      plane.pos.z = 150
      if (plane.phase === 'attack' && distance < 220) {
        const flight = 24
        const aim = { x: player.pos.x + player.vel.x * flight, y: player.pos.y + player.vel.y * flight, z: 0 }
        const bomb: ProjectileEntity = {
          kind: 'projectile', id: `bomb:${plane.id}`, ownerId: plane.id,
          weaponType: 'gun', weaponId: 'weapon.aircraft.bomb', pos: { ...plane.pos }, launchPos: { ...plane.pos }, targetPos: aim,
          vel: { x: (aim.x - plane.pos.x) / flight, y: (aim.y - plane.pos.y) / flight, z: 0 },
          lifetime: flight, initialLifetime: flight, maxHeight: 0, damage: 22 * (state.enemyModifiers?.attack ?? 1), destroyed: false,
        }
        entities.set(bomb.id, bomb)
        events.push({ tick: state.tick, type: 'weapon.fired', sourceId: plane.id, weaponId: bomb.weaponId, position: { ...plane.pos }, targetPosition: aim })
        plane.phase = 'return'
      } else if (plane.phase === 'return' && distance < 180) { entities.delete(plane.id); continue }
    }
    entities.set(plane.id, plane)
  }
  return { ...state, entities, eventLog: events }
}
