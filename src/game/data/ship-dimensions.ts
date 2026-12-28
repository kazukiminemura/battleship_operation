import { TEST_SHIP_ID, TEST_SHIP_SIZE } from './debug-batteries'
import { PROTOTYPE_HULLS } from './default-armament'
import { ALL_HULLS } from './hull-catalog'
import { designHullSize } from './hull-size'
import historicalDimensions from './historical-dimensions.json'
import { HAYATE_ID, HAYATE_SIZE } from './hayate'

export const SHIP_DIMS: Record<string, { l: number; w: number; h: number }> = {
  [TEST_SHIP_ID]: { l: TEST_SHIP_SIZE.length, w: TEST_SHIP_SIZE.beam, h: TEST_SHIP_SIZE.length * TEST_SHIP_SIZE.freeboard },
  [HAYATE_ID]: { l: HAYATE_SIZE.length, w: HAYATE_SIZE.beam, h: HAYATE_SIZE.length * HAYATE_SIZE.freeboard },
  'hull.destroyer.basic':       { l: 145, w: 30, h: 16 },
  'hull.dd.improved':           { l: 155, w: 32, h: 18 },
  'hull.dd.elite':              { l: 165, w: 34, h: 20 },
  'hull.enemy.destroyer.basic': { l: 90,  w: 20, h: 11 },
  'hull.cruiser.player':        { l: 205, w: 48, h: 29 },
  'hull.cl.heavy':              { l: 240, w: 58, h: 34 },
  'hull.ca.elite':              { l: 250, w: 62, h: 36 },
  'hull.cruiser.basic':         { l: 165, w: 36, h: 22 },
  'hull.battleship.basic':      { l: 285, w: 68, h: 42 },
  'hull.bb.fast':               { l: 290, w: 70, h: 42 },
  'hull.bb.super':              { l: 310, w: 82, h: 48 },
  'hull.bb.yukimura':           { l: 278, w: 74, h: 44 },
  'hull.enemy.boss.dreadnought': { l: 340, w: 82, h: 54 },
}

/** Returns ship dimensions scaled by armor grade (armorBonus 0→100 yields +0%→+20% size). */
export function scaledShipDims(templateId: string, armorBonus = 0, size = 1): { l: number; w: number; h: number } {
  const base = SHIP_DIMS[templateId] ?? { l: 100, w: 22, h: 12 }
  const s = size * (1 + armorBonus * 0.002)
  return { l: base.l * s, w: base.w * s, h: base.h * s }
}

export type ShipShapeClass = 'destroyer' | 'cruiser' | 'battleship' | 'yukimura' | 'boss'

export const SHIP_SHAPES: Record<string, ShipShapeClass> = {
  [TEST_SHIP_ID]: 'battleship',
  [HAYATE_ID]: 'destroyer',
  'hull.enemy.destroyer.basic': 'destroyer',
  'hull.cruiser.basic': 'cruiser',
  'hull.bb.yukimura': 'yukimura',
  'hull.enemy.boss.dreadnought': 'boss',
}

// Saved placement grids use legacy coordinates. Project their size ratios onto
// each class's historical reference hull, including draft along the vertical axis.
type HistoricShape = keyof typeof historicalDimensions
const enlarged = new Map<string, typeof historicalDimensions[HistoricShape]>([[HAYATE_ID, HAYATE_SIZE], [TEST_SHIP_ID, TEST_SHIP_SIZE]])
// Fictional enemy hulls in metres. Rendering and hit envelopes share these dimensions.
function enemyHull(id: string, shape: HistoricShape, length: number, beam: number, draft: number,
  freeboard = historicalDimensions[shape].freeboard) {
  const key = `hull.enemy.${id}`
  SHIP_SHAPES[key] = shape
  SHIP_DIMS[key] = { l: length, w: beam, h: length * freeboard }
  enlarged.set(key, { length, beam, draft, freeboard })
}
enemyHull('boat', 'destroyer', 42, 7, 1.5, .048)
enemyHull('patrol', 'destroyer', 68, 9, 2.4, .045)
enemyHull('transport', 'destroyer', 132, 21, 6, .055)
enemyHull('torpedo-boat', 'destroyer', 48, 7.6, 1.6, .04)
enemyHull('missile-boat', 'destroyer', 58, 9.2, 2, .047)
enemyHull('frigate', 'destroyer', 102, 12, 3.4)
enemyHull('torpedo-destroyer', 'destroyer', 128, 12.5, 4)
enemyHull('gun-cruiser', 'cruiser', 216, 25, 7)
enemyHull('armored-guard', 'battleship', 208, 36, 9)
enemyHull('laser-cruiser', 'cruiser', 170, 18, 5)
enemyHull('light-cruiser', 'cruiser', 162, 15, 5)
enemyHull('heavy-cruiser', 'cruiser', 207, 21, 6.4)
enemyHull('aa-cruiser', 'cruiser', 178, 18, 5.5)
enemyHull('battlecruiser', 'battleship', 224, 27, 8)
enemyHull('battleship', 'battleship', 249, 35, 9.5)
enemyHull('super-battleship', 'battleship', 286, 42, 11.2)
enemyHull('light-carrier', 'cruiser', 186, 25, 6)
enemyHull('carrier', 'battleship', 261, 38, 8.7)
enemyHull('aviation-battleship', 'battleship', 231, 33, 9.2)
enemyHull('submarine', 'destroyer', 86, 8, 4.5, .019)
enemyHull('submarine-carrier', 'destroyer', 124, 12, 6, .021)

for (const hull of ALL_HULLS) {
  const { templateId, shipType } = hull
  const referenceId = PROTOTYPE_HULLS[shipType]
  SHIP_SHAPES[templateId] ??= shipType
  if (templateId === referenceId || SHIP_SHAPES[templateId] !== shipType) continue
  const grid = designHullSize(templateId)
  const reference = designHullSize(referenceId)
  const size = historicalDimensions[shipType]
  const length = Math.round(size.length * grid.lengthM / reference.lengthM * 10) / 10
  const beam = Math.round(size.beam * grid.beamM / reference.beamM * 10) / 10
  SHIP_DIMS[templateId] ??= { l: length, w: beam, h: length * size.freeboard }
  enlarged.set(templateId, {
    length, beam,
    draft: Math.round(size.draft * length / size.length * 100) / 100, freeboard: size.freeboard,
  })
}

export function hullMetres(templateId: string, type: HistoricShape) {
  return enlarged.get(templateId) ?? historicalDimensions[type]
}

/** Hull metres, with freeboard measured above the waterline. Fictional hulls retain their armor scaling. */
export function modelDimensions(templateId: string, shape: ShipShapeClass, armorBonus = 0): { l: number; w: number; h: number } {
  if (shape === 'boss' || shape === 'yukimura') return scaledShipDims(templateId, armorBonus)
  const { length, beam, freeboard } = hullMetres(templateId, shape)
  return { l: length, w: beam, h: length * freeboard }
}

/** Shared presentation scale and hull proportions used by rendering and contact envelopes. */
export function visualScaleForShip(shape: ShipShapeClass): number {
  if (shape === 'boss') return 2.40
  return 2.72
}

export function shipLengthToBeam(shape: ShipShapeClass, templateId = ''): number {
  if (shape === 'boss' || shape === 'yukimura') return 7.3
  const { length, beam } = hullMetres(templateId, shape)
  return length / beam
}

export const MODEL_UNITS_PER_METRE = .045
const MODEL_UNIT_SCALE = .04725

export function worldUnitsPerMetre(shape: ShipShapeClass): number {
  return visualScaleForShip(shape) * (MODEL_UNITS_PER_METRE / MODEL_UNIT_SCALE)
}

/** Keep legacy weapon origins on the original ships. The enlarged models use
 * their actual waterline footprint for launchers without a traversing turret. */
export function weaponMountDimensions(templateId: string, multiplier = 1): { l: number; w: number } {
  if (multiplier !== 1) return scaledShipDims(templateId, 0, multiplier)
  const size = enlarged.get(templateId)
  if (!size) return SHIP_DIMS[templateId] ?? { l: 100, w: 22 }
  const scale = worldUnitsPerMetre(SHIP_SHAPES[templateId]!)
  return { l: size.length * scale, w: size.beam * scale }
}

/** Converts unscaled, ship-local kit positions to combat world distances. */
export function combatModelScale(templateId: string, multiplier = 1): number {
  return multiplier * visualScaleForShip(SHIP_SHAPES[templateId] ?? 'destroyer') / MODEL_UNIT_SCALE
}

/** Legacy mounts shared by rendering and simulation. Unassigned slots have
 * distinct fallbacks: spread the models on deck, fire from the ship centre. */
export function weaponLocalOffset(weaponId: string, weaponIdx: number, dim: { l: number; w: number }): { lon: number; lat: number } | undefined {
  if (weaponId.includes('forward')) return { lon: dim.l * 0.34, lat: 0 }
  if (weaponId.includes('center')) return { lon: dim.l * 0.10, lat: 0 }
  if (weaponId.includes('aft')) return { lon: -dim.l * 0.32, lat: 0 }
  if (weaponId.includes('port')) return { lon: -dim.l * 0.08, lat: dim.w * 0.28 }
  if (weaponId.includes('starboard')) return { lon: -dim.l * 0.08, lat: -dim.w * 0.28 }
  if (weaponId.includes('torpedo')) return { lon: -dim.l * 0.03, lat: weaponIdx % 2 === 0 ? dim.w * 0.36 : -dim.w * 0.36 }
  if (weaponId.includes('aa')) return { lon: -dim.l * 0.02, lat: 0 }
  if (weaponId.includes('missile')) return { lon: -dim.l * 0.18, lat: 0 }
  if (weaponIdx === 0) return { lon: dim.l * 0.26, lat: 0 }
  if (weaponIdx === 1) return { lon: -dim.l * 0.26, lat: 0 }
  return undefined
}
