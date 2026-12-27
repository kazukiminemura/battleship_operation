import { isMetricLauncher } from '../game/rendering/metric-armament'
import { designHullSize } from '../game/data/hull-size'
import { DESIGN_CELL_METERS } from '../game/data/gun-mount-geometry'
import { cellToMount } from './gun-clearance'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import type { PlayerShipType } from '../game/data/masterdata'
import { firingArcForWeapon } from '../game/simulation/firing-arcs'
import { isDepthCharge } from '../game/simulation/depth-charge'
import type {
  HLGGridSpec, HLGPartDefinition, HLGCell, HLGRotation, HLGFootprint, HLGZone,
  HLGComponentInstance,
} from './hlg-types'

const GRID_CELL_METERS = DESIGN_CELL_METERS
const GRID_MARGIN_CELLS = 2

export function hlgGridSpec(hull: HullCatalogEntry): HLGGridSpec {
  const { lengthM, beamM } = designHullSize(hull.templateId)
  const lengthCells = Math.ceil(lengthM / GRID_CELL_METERS)
  const beamCells = beamM / GRID_CELL_METERS
  const cols = makeOdd(Math.max(9, Math.ceil(beamCells) + GRID_MARGIN_CELLS * 2))
  const rows = makeOdd(lengthCells + GRID_MARGIN_CELLS * 2)
  return { cols, rows, lengthCells, beamCells, centerC: Math.floor(cols / 2), topR: GRID_MARGIN_CELLS, lengthM, beamM }
}

export function depthMount(part: HLGPartDefinition) {
  if (part.type !== 'torpedo') return
  const id = part.partId.replace('part.weapon.', '')
  if (isDepthCharge(id)) return id === 'weapon.torpedo.asw.depth' ? 'rocket' : 'stern'
}

// Use the same longitudinal origin as the mount exported to combat.
export function placementRotation(spec: HLGGridSpec, part: HLGPartDefinition, cell: HLGCell, fallback: HLGRotation = 0): HLGRotation {
  if (!part.type) return part.fixedRotation ?? fallback
  const mount = cellToMount(cell.c, cell.r, spec)
  if (depthMount(part)) {
    const bearing = firingArcForWeapon(part.type, mount).center
    if (Math.abs(bearing) === Math.PI / 2) return bearing > 0 ? 90 : 270
    return bearing === 0 ? 0 : 180
  }
  const aft = mount.y > 0
  // Metric torpedo tubes are modelled across the deck at zero degrees.
  if (isMetricLauncher(part.partId.replace('part.weapon.', ''))) return aft ? 270 : 90
  return aft ? 180 : 0
}

export function rotateFootprint(footprint: HLGFootprint, rotation: HLGRotation): HLGFootprint {
  return rotation === 90 || rotation === 270 ? { w: footprint.h, h: footprint.w } : footprint
}

// Deck fittings use the actual deck pitches. Rotate in cells first because
// pitch along the keel and pitch across the beam differ on the same hull.
export function structureFootprint(part: HLGPartDefinition, rotation: HLGRotation, spec: HLGGridSpec) {
  if (part.category === 'bridge' || part.category === 'funnel') {
    const size = rotateFootprint(part.footprint, part.fixedRotation ?? rotation)
    return { length: size.h / (spec.lengthCells - 1), beam: size.w / spec.beamCells }
  }
  return { length: part.footprint.h / spec.lengthCells, beam: part.footprint.w / spec.beamCells }
}

export function hlgCellIsInsideHull(hull: HullCatalogEntry, cell: HLGCell): boolean {
  const spec = hlgGridSpec(hull)
  const nx = (cell.c + 0.5 - (spec.centerC + 0.5)) / (spec.beamCells / 2)
  const ny = ((cell.r + 0.5 - spec.topR) / Math.max(1, spec.lengthCells - 1)) * 2 - 1
  if (ny < -1 || ny > 1) return false
  return Math.abs(nx) <= hlgHullHalfWidth(ny, hull.shipType)
}

export function hlgCellZones(hull: HullCatalogEntry, cell: HLGCell): HLGZone[] {
  const spec = hlgGridSpec(hull)
  const nx = (cell.c + 0.5 - (spec.centerC + 0.5)) / (spec.beamCells / 2)
  const ny = ((cell.r + 0.5 - spec.topR) / Math.max(1, spec.lengthCells - 1)) * 2 - 1
  const lengthZone: HLGZone = ny < -0.38 ? 'fore' : ny > 0.38 ? 'aft' : 'mid'
  return [lengthZone, Math.abs(nx) > 0.58 ? 'side' : 'deck', 'internal']
}

export function componentRect(component: HLGComponentInstance, part: HLGPartDefinition): { left: number; top: number; w: number; h: number } {
  const footprint = rotateFootprint(part.footprint, part.fixedRotation ?? component.rotation)
  return {
    left: component.cell.c + 0.5 - footprint.w / 2,
    top: component.cell.r + 0.5 - footprint.h / 2,
    w: footprint.w,
    h: footprint.h,
  }
}

/** The below-deck ring stays centred on the pivot even on a raised or turned mount. */
export function turretRing(component: HLGComponentInstance, part: HLGPartDefinition) {
  if (part.type !== 'gun' && part.type !== 'secondary') return null
  const size = Math.min(part.footprint.w, part.footprint.h)
  return { left: component.cell.c + .5 - size / 2, top: component.cell.r + .5 - size / 2, w: size, h: size }
}

export function hlgHullHalfWidth(ny: number, shipClass: PlayerShipType): number {
  const fine = shipClass === 'destroyer' ? 0.82 : shipClass === 'cruiser' ? 0.92 : 1
  if (ny < -0.84) return Math.max(0.02, (ny + 1) / 0.16 * 0.34 * fine)
  if (ny < -0.48) return (0.34 + (ny + 0.84) / 0.36 * 0.66) * fine
  if (ny < 0.54) return (1.0 - Math.abs(ny - 0.02) * 0.06) * fine
  if (ny < 0.86) return (0.94 - (ny - 0.54) / 0.32 * 0.24) * fine
  return (0.70 - (ny - 0.86) / 0.14 * 0.20) * fine
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function makeOdd(value: number): number {
  return value % 2 === 0 ? value + 1 : value
}
