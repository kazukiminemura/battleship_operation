import { makeShipFromTemplate } from '../data/masterdata'
import { escortLoadouts, type EscortRole } from '../data/escort-projects'
import { stations, stationFor } from './escort-formation'
import { WORLD_SIZE } from './movement'
import { contactEnvelope, shipContact } from './ship-contact'
import { hullTouchesLand } from './shore-contact'
import type { CombatState, ShipEntity } from './types'

/** Try the formation station first, then nearby water in a fixed order. */
function findBerth(ship: ShipEntity, state: CombatState) {
  const margin = contactEnvelope(ship).diagonal / 2
  for (let radius = 0; radius <= 1800; radius += 120) {
    for (let i = 0; i < (radius ? 24 : 1); i++) {
      const a = ship.angle + i * Math.PI / 12
      const x = ship.pos.x + Math.cos(a) * radius, y = ship.pos.y + Math.sin(a) * radius
      if (Math.min(x, y, WORLD_SIZE - x, WORLD_SIZE - y) < margin) continue
      if (hullTouchesLand(ship, x, y, state.mapObstacles)) continue
      const candidate = { ...ship, pos: { x, y, z: 0 } }
      const blocked = [...state.entities.values()].some(other => other.kind === 'ship' &&
        (Math.hypot(other.pos.x - x, other.pos.y - y) < 320 || shipContact(candidate, other)))
      if (!blocked) return candidate
    }
  }
}

export function deployEscorts(state: CombatState, roles: readonly (EscortRole | null)[]): CombatState {
  const leader = state.entities.get('ship.player')
  if (leader?.kind !== 'ship' || leader.destroyed || !roles.length) return state
  const fleet = { ...state, entities: new Map(state.entities) }
  for (const [index, station] of stations.entries()) {
    const role = roles[index]
    if (!role || fleet.entities.has(station.id)) continue
    const { templateId, types } = escortLoadouts[role]
    const ship = makeShipFromTemplate({
      id: station.id, templateId, team: 'player',
      angle: leader.angle, ...stationFor(leader, station),
    })
    // Basic escorts always retain their twin gun, including the AA and torpedo variants.
    ship.weapons = ship.weapons.filter(w => types.includes(w.type) ||
      (templateId === 'hull.dd.improved' && w.id === 'weapon.gun.127mm.twin'))
    const placed = findBerth(ship, fleet)
    if (placed) fleet.entities.set(ship.id, placed)
  }
  return fleet
}

export const TRANSPORT_ID = 'ship.transport'

export function deployTransport(state: CombatState, leader: ShipEntity): CombatState {
  const hull = makeShipFromTemplate({
    id: TRANSPORT_ID, templateId: 'hull.destroyer.basic', team: 'player',
    angle: leader.angle, ...stationFor(leader, { forward: -620, side: 0 }),
  })
  const ship = findBerth(hull, state)
  if (!ship) return state
  const entities = new Map(state.entities)
  // The return convoy carries reinforced freighters against long-range cruiser salvos.
  const hp = state.stage > 30 ? 1450 : 780
  entities.set(TRANSPORT_ID, { ...ship, weapons: [], maxHp: hp, hp, maxSpeed: 1.2, targetSpeed: 1.2 })
  return { ...state, entities }
}
