import { modelDimensions, SHIP_SHAPES, shipLengthToBeam, worldUnitsPerMetre } from '../data/ship-dimensions'
import type { ShipEntity } from './types'

export function shipContactDimensions(ship: ShipEntity): { length: number; beam: number } {
  const shape = SHIP_SHAPES[ship.templateId] ?? 'destroyer'
  const length = modelDimensions(ship.templateId, shape, ship.armorBonus).l * worldUnitsPerMetre(shape) * (ship.superweaponScale ?? 1)
  return { length, beam: length / shipLengthToBeam(shape, ship.templateId) }
}

export function contactEnvelope(ship: ShipEntity, padding = 0) {
  const dimensions = shipContactDimensions(ship)
  const length = dimensions.length + 2 * padding
  const beam = dimensions.beam + 2 * padding
  return { length, beam, diagonal: Math.hypot(length, beam) }
}

/** Minimum translation between the two oriented hull envelopes, or no contact. */
export function shipContact(a: ShipEntity, b: ShipEntity, ad = contactEnvelope(a), bd = contactEnvelope(b)): { nx: number; ny: number; overlap: number } | undefined {
  const dx = b.pos.x - a.pos.x, dy = b.pos.y - a.pos.y
  const broadRadius = (ad.diagonal + bd.diagonal) / 2
  if (Math.abs(dx) > broadRadius || Math.abs(dy) > broadRadius) return
  const ax = Math.cos(a.angle), ay = Math.sin(a.angle)
  const bx = Math.cos(b.angle), by = Math.sin(b.angle)
  let overlap = Infinity, nx = 1, ny = 0
  for (const [rx, ry] of [[ax, ay], [-ay, ax], [bx, by], [-by, bx]] as const) {
    const ar = Math.abs(rx * ax + ry * ay) * ad.length / 2 + Math.abs(-rx * ay + ry * ax) * ad.beam / 2
    const br = Math.abs(rx * bx + ry * by) * bd.length / 2 + Math.abs(-rx * by + ry * bx) * bd.beam / 2
    const distance = dx * rx + dy * ry
    const penetration = ar + br - Math.abs(distance)
    if (penetration <= 0.001) return
    if (penetration < overlap) { overlap = penetration; const sign = distance < 0 ? -1 : 1; nx = rx * sign; ny = ry * sign }
  }
  return { nx, ny, overlap }
}
