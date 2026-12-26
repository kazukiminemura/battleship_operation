import { obstacleSteer, shipCollisionAvoidance } from './ai'
import { TRANSPORT_ID } from './escort-deployment'
import { formationOffset, stationFor, stations } from './escort-formation'
import { movementScale } from './movement'
import { generateShipFireCommands } from './player-auto-commands'
import type { CombatState, Command } from './types'

export { escortProjects, type EscortRole } from '../data/escort-projects'
export { deployEscorts, deployTransport, TRANSPORT_ID } from './escort-deployment'
export { cycleEscort, cycleFleetOrder, fleetOrderLabel, selectedEscort, type FleetOrder } from './fleet-orders'

export function escortCommands(state: CombatState): Command[] {
  const leader = state.entities.get('ship.player')
  if (leader?.kind !== 'ship' || leader.destroyed || state.missionResult !== 'none') return []
  const commands: Command[] = []
  const convoy = state.entities.get(TRANSPORT_ID)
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
    const target = stationFor(anchor, formationOffset(station, index, order))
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
    const factor = shore ? .3 : avoidance?.speedFactor ?? Math.max(0, Math.cos(delta))
    commands.push({ tick, actorId, type: 'move', value: speed < .25 ? 0 : speed * factor })
    if (ship.weapons.some(w => w.ammo > 0 && w.cooldownTick <= 0)) {
      commands.push(...generateShipFireCommands(state, ship))
    }
  }
  return commands
}
