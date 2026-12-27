import type { CombatState, ShipEntity } from './types'
import type { FleetOrder } from './fleet-orders'

// Positions in the flagship's local frame, in world units.
export const stations = [
  { id: 'ship.escort.1', label: '左後方', forward: -50, side: -440 },
  { id: 'ship.escort.2', label: '右後方', forward: -50, side: 440 },
  { id: 'ship.escort.3', label: '左前方', forward: 620, side: -220 },
  { id: 'ship.escort.4', label: '右前方', forward: 620, side: 220 },
  { id: 'ship.escort.5', label: '左後衛', forward: -620, side: -900 },
  { id: 'ship.escort.6', label: '右後衛', forward: -620, side: 900 },
  { id: 'ship.escort.7', label: '左前衛', forward: 620, side: -770 },
  { id: 'ship.escort.8', label: '右前衛', forward: 620, side: 770 },
  { id: 'ship.escort.9', label: '先頭', forward: 1150, side: 0 },
] as const

type Offset = { forward: number, side: number }

export function stationFor(leader: ShipEntity, station: Offset) {
  const c = Math.cos(leader.angle), s = Math.sin(leader.angle)
  return {
    x: leader.pos.x + station.forward * c - station.side * s,
    y: leader.pos.y + station.forward * s + station.side * c,
    z: 0,
  }
}

export function formationOffset(station: Offset, index: number, order?: FleetOrder): Offset {
  switch (order) {
    case 'column': return { forward: -(index + 1) * 440, side: 0 }
    case 'screen': return { forward: station.forward + 850, side: station.side }
    case 'guard':
      // The centreline scout covers the stern beyond the inner guard pair.
      if (station.side === 0) return { forward: -940, side: 0 }
      return { forward: station.forward > 0 ? -450 : 200, side: station.side * .8 }
    default: return station
  }
}

export function screenHeading(state: CombatState, leader: ShipEntity) {
  if (state.entryPath?.length || state.extraction) return
  let nearest = 6500, heading: number | undefined
  for (const id of state.detectedByPlayer) {
    const contact = state.entities.get(id)
    if (contact?.kind !== 'ship' || contact.team !== 'enemy' || contact.destroyed) continue
    const dx = contact.pos.x - leader.pos.x, dy = contact.pos.y - leader.pos.y
    const distance = Math.hypot(dx, dy)
    if (distance >= nearest) continue
    nearest = distance
    heading = Math.atan2(dy, dx)
  }
  return heading
}
