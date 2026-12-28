import { activeFlagship, type AircraftEntity, type CombatState, type ProjectileEntity, type ShipEntity, type Vec3 } from './types'
import { advanceAircraft } from './aircraft-flight'
import { launchScheduledAircraft } from './aircraft-launch'
import { getWeaponConfig } from './weapon-strategies'
import { predictLeadPosition } from './player-auto-commands'

function releasePayload(state: CombatState, plane: AircraftEntity, player: ShipEntity): void {
  const power = (plane.payloadRate ?? 1) * (state.enemyModifiers?.attack ?? 1)

  function launch(id: string, weaponType: ProjectileEntity['weaponType'], weaponId: string,
    damage: number, flight: number, aim: Vec3) {
    const start = { ...plane.pos, z: weaponType === 'torpedo' ? 0 : plane.pos.z }
    // The aircraft can land before impact. Preserve allegiance on the projectile.
    const shot: ProjectileEntity = {
      kind: 'projectile', id, ownerId: plane.id, ownerTeam: plane.team,
      weaponType, weaponId, pos: start, launchPos: start, targetPos: aim,
      vel: { x: (aim.x - start.x) / flight, y: (aim.y - start.y) / flight, z: 0 },
      lifetime: flight, initialLifetime: flight, maxHeight: 0, damage: damage * power, destroyed: false,
    }
    state.entities.set(id, shot)
    state.eventLog.push({ tick: state.tick, type: 'weapon.fired', sourceId: plane.id, weaponId, position: start, targetPosition: aim })
  }

  if (plane.airframe === 'torpedo' || plane.airframe === 'rocket' ||
    plane.airframe === 'naval-jet' || plane.airframe === 'strike-jet') {
    const torpedo = plane.airframe === 'torpedo'
    const type = torpedo ? 'torpedo' : 'missile'
    const weaponId = torpedo ? 'weapon.torpedo.533mm.basic' : 'weapon.missile.rocket.12cm'
    const { speed, lifetime } = getWeaponConfig(weaponId, type)
    const aim = predictLeadPosition(plane.pos, player, speed)
    const distance = Math.hypot(aim.x - plane.pos.x, aim.y - plane.pos.y)
    const flight = Math.max(1, Math.ceil(distance / speed))
    if (flight > lifetime) {
      aim.x = plane.pos.x + (aim.x - plane.pos.x) * lifetime / flight
      aim.y = plane.pos.y + (aim.y - plane.pos.y) * lifetime / flight
    }
    for (const offset of torpedo ? [0] : [-21, -7, 7, 21]) {
      launch(plane.airframe + ':' + plane.id + ':' + offset, type, weaponId, torpedo ? 56 : 9, Math.min(lifetime, flight), {
        x: aim.x - Math.sin(plane.angle) * offset, y: aim.y + Math.cos(plane.angle) * offset, z: 0,
      })
    }
    return
  }

  const dive = plane.airframe === 'dive'
  const flight = dive ? 12 : 24
  launch('bomb:' + plane.id, 'gun', 'weapon.aircraft.bomb', dive ? 36 : 22, flight,
    { x: player.pos.x + player.vel.x * flight, y: player.pos.y + player.vel.y * flight, z: 0 })
}

export function stepAircraft(state: CombatState, owned?: CombatState['entities']): CombatState {
  if (state.missionResult !== 'none') return state
  const player = activeFlagship(state)
  if (!player) return state

  const next = launchScheduledAircraft(state, owned)
  for (const entity of next.entities.values()) {
    if (entity.kind !== 'aircraft') continue
    const plane = advanceAircraft(entity, next, player)
    if (!plane) {
      next.entities.delete(entity.id)
      continue
    }
    if (entity.phase === 'attack' && plane.phase === 'return') releasePayload(next, plane, player)
    next.entities.set(plane.id, plane)
  }
  return next
}
