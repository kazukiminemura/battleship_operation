import type { BuildingEntity } from '../simulation/types'
import { worldUnitsPerMetre } from './ship-dimensions'

const metre = worldUnitsPerMetre('battleship')
export const airfield = {
  runway: 1200 * metre, width: 40 * metre, apron: 280 * metre, depth: 62 * metre,
  taxiway: 920 * metre, taxiWidth: 15 * metre, lane: 55 * metre,
  row: 104 * metre, joint: 10 * metre, marking: .9 * metre,
  threshold: 560 * metre,
}

export const airfieldSites = [
  ...[-116, -72, -29, 29, 72, 116].map(x => ({ kind: 'hangar' as const, x: x * metre, y: airfield.row })),
  { kind: 'tower' as const, x: 0, y: airfield.row },
]

// The debug island runs north-south. Swapping axes is its own inverse.
export function airfieldAxes(base: BuildingEntity, along: number, across: number): [number, number] {
  return base.templateId === 'building.airfield.ns' ? [across, along] : [along, across]
}

export function airfieldPoint(base: BuildingEntity, along: number, across: number): [number, number] {
  const [dx, dy] = airfieldAxes(base, along, across)
  return [base.pos.x + dx, base.pos.y + dy]
}

export function onRunway(along: number, across: number) {
  return Math.abs(along) <= airfield.runway / 2 && Math.abs(across) <= airfield.width / 2
}

// Shared by point hits and laser segment clipping.
const { runway, width, apron, row, depth, lane, taxiway, taxiWidth } = airfield
const apronHalfDepth = (row + depth / 3 - lane) / 2
export const pavementRects = [
  { x: 0, y: 0, halfX: runway / 2, halfY: width / 2 },
  { x: 0, y: lane + apronHalfDepth, halfX: apron / 2, halfY: apronHalfDepth },
  { x: 0, y: lane, halfX: taxiway / 2, halfY: taxiWidth / 2 },
  ...[-1, 1].map(side => ({ x: side * (taxiway - taxiWidth) / 2, y: lane / 2, halfX: taxiWidth / 2, halfY: lane / 2 })),
]

export function onAirfieldPavement(along: number, across: number) {
  return pavementRects.some(r => Math.abs(along - r.x) <= r.halfX && Math.abs(across - r.y) <= r.halfY)
}
