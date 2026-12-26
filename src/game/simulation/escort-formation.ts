import type { ShipEntity } from './types'
import type { FleetOrder } from './fleet-orders'

// Positions in the flagship's local frame, in world units.
export const stations = [
  { id: 'ship.escort.1', forward: -50, side: -440 },
  { id: 'ship.escort.2', forward: -50, side: 440 },
  { id: 'ship.escort.3', forward: 620, side: -220 },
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
    case 'guard': return { forward: station.forward > 0 ? -450 : 200, side: station.side * .8 }
    default: return station
  }
}
