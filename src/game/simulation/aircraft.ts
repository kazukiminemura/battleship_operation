import type { AircraftEntity, CombatState, ProjectileEntity, ShipEntity } from './types'
import { advanceAircraft } from './aircraft-flight'
import { launchScheduledAircraft } from './aircraft-launch'

export { sortie, launchCarrierWing } from './aircraft-launch'

function releaseBomb(state: CombatState, plane: AircraftEntity, player: ShipEntity): void {
  const flight = 24
  const aim = { x: player.pos.x + player.vel.x * flight, y: player.pos.y + player.vel.y * flight, z: 0 }
  const bomb: ProjectileEntity = {
    kind: 'projectile', id: `bomb:${plane.id}`, ownerId: plane.id,
    weaponType: 'gun', weaponId: 'weapon.aircraft.bomb', pos: { ...plane.pos }, launchPos: { ...plane.pos }, targetPos: aim,
    vel: { x: (aim.x - plane.pos.x) / flight, y: (aim.y - plane.pos.y) / flight, z: 0 },
    lifetime: flight, initialLifetime: flight, maxHeight: 0, damage: 22 * (state.enemyModifiers?.attack ?? 1), destroyed: false,
  }
  state.entities.set(bomb.id, bomb)
  state.eventLog.push({ tick: state.tick, type: 'weapon.fired', sourceId: plane.id, weaponId: bomb.weaponId, position: { ...plane.pos }, targetPosition: aim })
}

export function stepAircraft(state: CombatState): CombatState {
  if (state.missionResult !== 'none') return state
  const player = state.entities.get('ship.player')
  if (player?.kind !== 'ship' || player.destroyed) return state

  const next = launchScheduledAircraft(state)
  for (const entity of next.entities.values()) {
    if (entity.kind !== 'aircraft') continue
    const plane = advanceAircraft(entity, next, player)
    if (!plane) {
      next.entities.delete(entity.id)
      continue
    }
    if (entity.phase === 'attack' && plane.phase === 'return') releaseBomb(next, plane, player)
    next.entities.set(plane.id, plane)
  }
  return next
}
