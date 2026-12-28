import { obstacleSteer, shipCollisionAvoidance } from './ai'
import { TRANSPORT_ID } from './escort-deployment'
import { formationOffset, screenHeading, stationFor, stations } from './escort-formation'
import { movementScale } from './movement'
import { hullTouchesLand } from './shore-contact'
import { generateShipFireCommands } from './player-auto-commands'
import { activeFlagship, type CombatState, type Command } from './types'

export { escortProjects, type EscortRole } from '../data/escort-projects'
export { deployEscorts, deployTransport, TRANSPORT_ID } from './escort-deployment'
export { cycleEscort, cycleFleetOrder, fleetOrderLabel, type FleetOrder } from './fleet-orders'

export function escortCommands(state: CombatState): Command[] {
  const leader = activeFlagship(state)
  if (!leader || state.missionResult !== 'none') return []
  const commands: Command[] = []
  const convoy = state.entities.get(TRANSPORT_ID)
  const heading = screenHeading(state, leader)
  const emergency = !state.entryPath?.length && !state.extraction && leader.hp <= .4 * leader.maxHp
  const responseTicks = 60 * (1 - (leader.systems?.command ?? 0) / 200)
  for (const [index, station] of stations.entries()) {
    const ship = state.entities.get(station.id)
    if (ship?.kind !== 'ship' || ship.destroyed || ship.team !== 'player') continue
    const order = state.escortOrders?.[ship.id] ?? state.fleetOrder
    const anchor = order === 'guard' && convoy?.kind === 'ship' && !convoy.destroyed ? convoy : leader
    if (order === 'hold') {
      commands.push({ tick: state.tick, actorId: ship.id, type: 'stop' }, ...generateShipFireCommands(state, ship))
      continue
    }
    const following = !order || order === 'follow'
    const closeGuard = following && emergency
    let target = stationFor(anchor, formationOffset(station, index, closeGuard ? 'guard' : order))
    // Keep explicit orders, especially transport guard and hold. Put one
    // forward ship on the firing line and its partner on the near flank.
    if (heading !== undefined && (order === 'screen' || following)) {
      const front = closeGuard || order === 'screen' ? 0 : 2
      if (index === front || index === front + 1) {
        const point = stationFor({ ...leader, angle: heading }, {
          forward: closeGuard ? 470 : order === 'screen' ? 1250 : 760,
          side: index === front ? 0 : 370,
        })
        if (!hullTouchesLand(ship, point.x, point.y, state.mapObstacles)) target = point
      }
    }
    // Flagship command shortens the correction horizon without raising top speed.
    const vx = anchor.vel.x + (target.x - ship.pos.x) / responseTicks
    const vy = anchor.vel.y + (target.y - ship.pos.y) / responseTicks
    const speed = Math.min(ship.maxSpeed, Math.hypot(vx, vy) / movementScale(state))
    const delta = (speed < .25 ? anchor.angle : Math.atan2(vy, vx)) - ship.angle
    const avoidance = shipCollisionAvoidance(ship, state)
    const shore = obstacleSteer(ship, state.mapObstacles)
    const turn = (shore || avoidance?.steer || 0) * ship.turnRate || Math.atan2(Math.sin(delta), Math.cos(delta))
    const actorId = ship.id, tick = state.tick
    if (Math.abs(turn) > .01) commands.push({ tick, actorId, type: 'rotate', value: turn })
    // Keep way on while turning back toward a station behind the ship.
    const factor = shore ? .3 : avoidance?.speedFactor ?? Math.max(.3, Math.cos(delta))
    commands.push({ tick, actorId, type: 'move', value: speed < .25 ? 0 : speed * factor })
    if (ship.weapons.some(w => w.ammo > 0 && w.cooldownTick <= 0)) {
      commands.push(...generateShipFireCommands(state, ship))
    }
  }
  return commands
}
