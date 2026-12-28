import type { AircraftEntity, CombatState, ShipEntity } from './types'
import { TICKS_PER_SECOND } from './ticker'
import { isOnLand } from './movement'

type Airframe = NonNullable<AircraftEntity['airframe']>

// World units and radians per tick. Keep similar turning radii within each pair.
const flightProfiles: Record<Airframe, { speed: number, turnRate: number, release?: number }> = {
  bomber:   { speed: 8, turnRate: .035 },
  heavy:    { speed: 7, turnRate: .031 },
  attacker: { speed: 12, turnRate: .075 },
  fighter:  { speed: 13, turnRate: .085 },
  torpedo:  { speed: 10, turnRate: .06, release: 640 },
  dive:     { speed: 11, turnRate: .085, release: 160 },
  rocket:   { speed: 15, turnRate: .08, release: 880 },
  gull:     { speed: 14, turnRate: .094 },
  twin:     { speed: 10, turnRate: .052 },
  'naval-jet': { speed: 19, turnRate: .103, release: 880 },
  'strike-jet': { speed: 16, turnRate: .086, release: 880 },
  'flying-wing': { speed: 12, turnRate: .064 },
}

function descend(entity: AircraftEntity, state: CombatState): AircraftEntity {
  // Destroyed aircraft remain visible, but cannot attack, return or be targeted.
  const angle = entity.angle + .025
  const speed = Math.hypot(entity.vel.x, entity.vel.y) * .995
  const vel = { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed, z: entity.vel.z - .12 }
  const pos = { x: entity.pos.x + vel.x, y: entity.pos.y + vel.y, z: Math.max(0, entity.pos.z + vel.z) }
  if (pos.z > 0) return { ...entity, angle, vel, pos }
  return {
    ...entity, angle, pos, vel: { x: 0, y: 0, z: 0 }, phase: 'crashed',
    impactTick: state.tick, impactOnLand: isOnLand(pos.x, pos.y, state.mapObstacles),
  }
}

// An absent result removes the aircraft after landing, expiry or impact cleanup.
export function advanceAircraft(entity: AircraftEntity, state: CombatState, player: ShipEntity): AircraftEntity | undefined {
  if (entity.phase === 'crashed') {
    const elapsed = state.tick - (entity.impactTick ?? state.tick)
    return elapsed >= 2 * TICKS_PER_SECOND ? undefined : entity
  }
  if (entity.phase === 'crashing') return descend(entity, state)
  const age = state.tick - entity.bornTick
  if (entity.destroyed || age > 90 * TICKS_PER_SECOND) return undefined

  const plane = { ...entity, pos: { ...entity.pos }, vel: { ...entity.vel } }
  const home = state.entities.get(plane.homeId)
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
    return plane
  }

  // Measure range before movement and release the payload after movement.
  const target = plane.phase === 'attack' ? player.pos
    : carrier || home?.kind === 'building' ? home.pos
      : { x: plane.pos.x + 2000, y: plane.pos.y }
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
  let altitude = 150
  const attacking = plane.phase === 'attack'
  if (attacking && plane.airframe === 'torpedo') altitude = 12
  if (attacking && plane.airframe === 'dive') altitude = Math.max(45, Math.min(260, 45 + (distance - 160) * .5))
  plane.vel.z = Math.max(-6, Math.min(4, altitude - plane.pos.z))
  plane.pos.z += plane.vel.z
  // Complete the approach before releasing, even if the carrier was facing away.
  const linedUp = !profile.release || Math.abs(turn) < .45
  const lowEnough = plane.airframe === 'torpedo' ? plane.pos.z <= 12 : plane.airframe !== 'dive' || plane.pos.z <= 80
  if (attacking && linedUp && lowEnough && distance < (profile.release ?? 220)) plane.phase = 'return'
  else if (plane.phase === 'return' && distance < 180) return undefined
  return plane
}
