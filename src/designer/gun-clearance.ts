import { galleryScale, yamatoBatteries } from '../game/rendering/yamato-aa'
import { gallerySection } from '../game/data/yamato-aa'
import { yamatoDeckhouses } from '../game/rendering/yamato-fittings'
import { Box3, Group, Mesh, type Object3D } from 'three'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { hullMetres } from '../game/data/ship-dimensions'
import type { DesignedWeapon } from '../game/data/ship-design-layout'
import { forwardBattery } from '../game/data/weapon-branches'
import { addWeapon, deckRise, MOUNT_BEAM_SCALE, MOUNT_LENGTH_SCALE, shipFrame } from '../game/rendering/weapon-model'
import { MODEL_UNITS_PER_METRE } from '../game/rendering/metric-armament'
import { DESIGN_CELL_METERS, gunMountGeometry, isGunMount, normalizedMountHeight } from '../game/data/gun-mount-geometry'
import type { HLGComponentInstance, HLGPartDefinition, HLGGridSpec } from './hlg-system'

interface Box { x: number; y: number; z: number; w: number; l: number; h: number }
export interface GunClearance { body: Box | null; housing?: Box; barrels: Box[]; decks?: Box[] }
const measured = new Map<string, GunClearance>()

// The side drawing's turret ring descends one metre below the waterline.
// Find the last station with that much draft on hullElevation's rising stern
// (960-unit elevation). Stop at the shaft exit even on deep-draft hulls.
const aftLimits = new Map<number, number>()
function aftRingLimit(draft: number): number {
  const cached = aftLimits.get(draft)
  if (cached !== undefined) return cached
  const cubic = (t: number, a: number, b: number, c: number, d: number) =>
    (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t ** 2 * c + t ** 3 * d
  let low = 0, high = 1
  for (let i = 0; i < 16; i++) {
    const t = (low + high) / 2
    if (cubic(t, .55, .375, .22, .18) * draft >= 1) low = t
    else high = t
  }
  const limit = cubic(low, 376, 390, 401, 420) / 960
  aftLimits.set(draft, limit)
  return limit
}

// Same deck loft as scripts/blender/build_battleship.py, in fractions of full length and beam.
export function halfDeckWidth(position: number, destroyer: boolean) {
  if (Math.abs(position) >= .5) return 0
  if (position > 0) return .5 * Math.sqrt(1 - (1 - Math.min(1, (.5 - position) / (destroyer ? .30 : .22))) ** 2)
  return .5 * Math.sin(Math.min(1, (.5 + position) / (destroyer ? .42 : .36)) * Math.PI / 2) ** .85
}

/** Measure the hardware seated on deck, not the projecting barrels or launch tubes. */
export function weaponFitsHull(hull: HullCatalogEntry, spec: HLGGridSpec, body: Box, ring?: { top: number; h: number } | null): boolean {
  const frame = shipFrame(hull)
  const pitch = MOUNT_LENGTH_SCALE * 2 / (spec.lengthCells - 1)
  const along = (row: number) => (row - spec.topR) * pitch - MOUNT_LENGTH_SCALE
  const aft = along(body.y + body.l), fore = along(body.y)
  if (aft >= .5 || fore <= -.5) return false
  const offset = Math.max(Math.abs(body.x - spec.centerC - .5), Math.abs(body.x + body.w - spec.centerC - .5))
  const halfWidth = offset * MOUNT_BEAM_SCALE * 2 / spec.beamCells
  const dd = frame.profile.kind === 'destroyer'
  if (halfWidth > Math.min(halfDeckWidth(fore, dd), halfDeckWidth(aft, dd))) return false
  return !ring || along(ring.top + ring.h) <= aftRingLimit(hullMetres(hull.templateId, frame.profile.kind).draft)
}

/** A fixed rack needs an unobstructed path from the bed to the water. */
export function obstructsLaunch(body: Box, direction: HLGComponentInstance['rotation'], other: GunClearance, spec: HLGGridSpec): boolean {
  const path = { ...body }
  if (direction === 0) path.y -= spec.rows
  if (direction === 270) path.x -= spec.cols
  if (direction === 0 || direction === 180) path.l += spec.rows
  else path.w += spec.cols
  return hitsBody(path, other)
}

export function componentGunGeometry(part: HLGPartDefinition) {
  return part.type && isGunMount(part.type) ? gunMountGeometry(part.partId.replace('part.weapon.', ''), part.type, part.footprint.h * DESIGN_CELL_METERS, part.footprint.w * DESIGN_CELL_METERS) : undefined
}

export function cellToMount(c: number, r: number, spec: HLGGridSpec): { x: number; y: number } {
  // The outer rows and columns extend past the original ±1 mounting area.
  return {
    x: (c - spec.centerC) / (spec.beamCells / 2),
    y: ((r + .5 - spec.topR) / Math.max(1, spec.lengthCells - 1)) * 2 - 1,
  }
}

export function weaponFromPart(part: HLGPartDefinition): DesignedWeapon {
  if (!part.type) throw new Error('Missing weapon type')
  // Generic launchers use one mesh per family. Grow it 20% per two extra cells.
  const launcherScale = part.type === 'torpedo' || part.type === 'missile'
    ? 1 + Math.max(0, part.footprint.w - (part.type === 'torpedo' ? 5 : 3)) * .1 : undefined
  return {
    id: part.partId.replace('part.weapon.', ''),
    name: part.name,
    type: part.type,
    mount: { x: 0, y: 0 },
    gunGeometry: componentGunGeometry(part),
    launcherScale,
    barrels: part.barrels,
    selected: false,
  }
}

export function previewWeapon(component: HLGComponentInstance, part: HLGPartDefinition, spec: HLGGridSpec): DesignedWeapon {
  return {
    ...weaponFromPart(part),
    mount: cellToMount(component.cell.c, component.cell.r, spec),
    instanceId: component.instanceId,
    rotation: component.rotation,
    mountHeight: normalizedMountHeight(component.mountHeight),
    designDimensions: { length: spec.lengthM, beam: spec.beamM },
    barrels: component.barrels ?? part.barrels,
  }
}

// Measure each rest pose once. Keep the turret and each barrel separate so
// a raised gun can overhang a lower one. The pedestal occupies the deck below it.
function measure(weapon: DesignedWeapon, hull: HullCatalogEntry, spec: HLGGridSpec): GunClearance {
  const frame = shipFrame(hull)
  const root = new Group()
  addWeapon(root, { ...weapon, mount: { x: 0, y: 0 } }, frame, undefined, !forwardBattery(weapon.id))
  root.updateMatrixWorld(true)
  const body = new Box3()
  const tubes = new Map<string, Box3>()
  root.traverse(node => {
    if (!(node instanceof Mesh)) return
    let target = body
    for (let parent: Object3D = node; parent !== root && parent.parent; parent = parent.parent) {
      if (!/^(gun-barrel|torpedo-tube)-/.test(parent.name)) continue
      target = tubes.get(parent.name) ?? new Box3()
      tubes.set(parent.name, target)
      break
    }
    target.expandByObject(node, true)
  })
  // Model +X is forward, +Z starboard. Plan distances are in cells, heights in metres.
  const beam = frame.w * MOUNT_BEAM_SCALE * 2 / spec.beamCells
  const length = frame.l * MOUNT_LENGTH_SCALE * 2 / (spec.lengthCells - 1)
  const project = ({ min, max }: Box3): Box => ({
    x: min.z / beam, y: -max.x / length, z: (min.y - frame.h * .44) / MODEL_UNITS_PER_METRE,
    w: (max.z - min.z) / beam, l: (max.x - min.x) / length, h: (max.y - min.y) / MODEL_UNITS_PER_METRE,
  })
  const turret = root.getObjectByName('gun-turret-housing')
  const housing = turret && project(new Box3().setFromObject(turret, true))
  return { body: project(body), housing, barrels: Array.from(tubes.values(), project) }
}

export function gunClearance(component: HLGComponentInstance, part: HLGPartDefinition, hull: HullCatalogEntry, spec: HLGGridSpec): GunClearance {
  if (part.category === 'aux' || part.category === 'boiler' || part.category === 'turbine' || part.category === 'armor' || part.allowedZones.includes('internal')) return { body: null, barrels: [] }
  const mount = cellToMount(component.cell.c, component.cell.r, spec)
  const x = spec.centerC + .5 + mount.x * spec.beamCells / 2
  const y = spec.topR + (mount.y + 1) * (spec.lengthCells - 1) / 2
  const frame = shipFrame(hull)
  const z = deckRise(mount.y, frame.h) / MODEL_UNITS_PER_METRE
  if (!part.type) {
    const rotated = component.rotation === 90 || component.rotation === 270
    const w = rotated ? part.footprint.h : part.footprint.w
    const l = rotated ? part.footprint.w : part.footprint.h
    const h = part.category === 'bridge' ? 12 : part.category === 'funnel' ? 10 : 3
    const clearance: GunClearance = { body: { x: x - w / 2, y: y - l / 2, z, w, l, h }, barrels: [] }
    const section = gallerySection(part.partId, component.factoryGallery)
    if (section) {
      const scale = galleryScale(frame.l, frame.w, hull.shipType === 'cruiser')
      const across = scale * spec.beamCells / (2 * frame.w * MOUNT_BEAM_SCALE)
      const along = scale * (spec.lengthCells - 1) / (2 * frame.l * MOUNT_LENGTH_SCALE)
      const angle = component.rotation * Math.PI / 180
      const boxes = yamatoBatteries[section].bounds.map(({ min, max }) => [
        (min.x + max.x) / 2, min.y, max.x - min.x, max.z - min.z, max.y - min.y, (min.z + max.z) / 2,
      ] as const)
      clearance.decks = [...yamatoDeckhouses[section], ...boxes].map(([center, bottom, length, beam, height, offset = 0]) => {
        const width = (rotated ? length : beam) * across
        const depth = (rotated ? beam : length) * along
        return {
          x: x + (Math.sin(angle) * center + Math.cos(angle) * offset) * across - width / 2,
          y: y - (Math.cos(angle) * center - Math.sin(angle) * offset) * along - depth / 2,
          z: z + bottom * scale / MODEL_UNITS_PER_METRE,
          w: width, l: depth, h: height * scale / MODEL_UNITS_PER_METRE,
        }
      })
    }
    return clearance
  }
  const key = [hull.templateId, part.partId, part.footprint.w, part.footprint.h, component.rotation, normalizedMountHeight(component.mountHeight), component.barrels ?? part.barrels].join('/')
  let local = measured.get(key)
  if (!local) {
    local = measure(previewWeapon(component, part, spec), hull, spec)
    measured.set(key, local)
  }
  const translate = (box: Box) => ({ ...box, x: box.x + x, y: box.y + y, z: box.z + z })
  return { body: local.body && translate(local.body), housing: local.housing && translate(local.housing), barrels: local.barrels.map(translate) }
}

export function bodiesInterfere(a: GunClearance, b: GunClearance): boolean {
  if (!a.body || !b.body) return false
  return hitsBody(a.body, b) || hitsBody(b.body, a) ||
    !!a.decks?.some(left => b.decks?.some(right => intersects(left, right)))
}

function hitsBody(box: Box, other: GunClearance): boolean {
  return !!other.body && (intersects(box, other.body) || !!other.decks?.some(deck => intersects(box, deck)))
}

function intersects(a: Box, b: Box): boolean {
  return a.x < b.x + b.w - 1e-6 && a.x + a.w > b.x + 1e-6 && a.y < b.y + b.l - 1e-6 && a.y + a.l > b.y + 1e-6 && a.z < b.z + b.h - 1e-6 && a.z + a.h > b.z + 1e-6
}

export function barrelsInterfere(a: GunClearance, b: GunClearance): boolean {
  return a.barrels.some(barrel => hitsBody(barrel, b) || b.barrels.some(other => intersects(barrel, other))) ||
    b.barrels.some(barrel => hitsBody(barrel, a))
}
