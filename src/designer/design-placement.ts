import { isGunMount, normalizedMountHeight } from '../game/data/gun-mount-geometry'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { isMetricLauncher } from '../game/rendering/metric-armament'
import { slotBarrels, canPlaceHLGPart, HLG_PART_BY_ID, hlgGridSpec, placementRotation, makeComponent, type HLGCell, type HLGComponentInstance, type HLGDesign, type HLGPartDefinition, type HLGRotation } from './hlg-system'

export function designerLayerForPart(part: HLGPartDefinition): 'internal' | 'deck' {
  return part.category === 'aux' || part.category === 'boiler' || part.category === 'turbine' ? 'internal' : 'deck'
}

export function mirroredPlacementCell(hull: HullCatalogEntry, cell: HLGCell): HLGCell | null {
  const spec = hlgGridSpec(hull)
  if (cell.c === spec.centerC) return null
  const c = spec.centerC * 2 - cell.c
  return c >= 0 && c < spec.cols ? { c, r: cell.r } : null
}

export function mirroredRotation(part: HLGPartDefinition, rotation: HLGRotation): HLGRotation {
  if (!part.type) return rotation
  // The metric launcher model starts across the deck, other weapons face forward.
  const axis = isMetricLauncher(part.partId.replace('part.weapon.', '')) ? 180 : 0
  return ((axis - rotation + 360) % 360) as HLGRotation
}

export const MIRROR_PREVIEW_ID = 'mirror-preview'

export function oppositeWeapon(hull: HullCatalogEntry, design: HLGDesign, source: HLGComponentInstance) {
  const mirror = mirroredPlacementCell(hull, source.cell)
  if (!mirror || source.category === 'aux' || source.category === 'armor') return
  return design.components.find(c => c.cell.c === mirror.c && c.cell.r === mirror.r &&
    c.partId === source.partId && c.weaponSlot === source.weaponSlot && c.barrels === source.barrels &&
    (c.mountHeight ?? 0) === (source.mountHeight ?? 0))
}

/** The caller validates the primary move. A blocked copy never overwrites a neighbour. */
export function mirrorWeaponEdit(hull: HullCatalogEntry, design: HLGDesign, source: HLGComponentInstance,
  cell: HLGCell, preview = false): { design: HLGDesign; status: 'single' | 'blocked' | 'paired' | 'added' } {
  const moving = source.cell.c !== cell.c || source.cell.r !== cell.r
  const part = HLG_PART_BY_ID[source.partId]
  const facing = moving && part ? placementRotation(hlgGridSpec(hull), part, cell, source.rotation) : source.rotation
  const moved = moving ? { ...design, components: design.components.map(c =>
    c.instanceId === source.instanceId ? { ...c, cell, rotation: facing } : c) } : design
  const mirror = mirroredPlacementCell(hull, cell)
  const partner = oppositeWeapon(hull, design, source)
  const without = partner ? { ...moved, components: moved.components.filter(c => c !== partner) } : moved
  if (cell.c === hlgGridSpec(hull).centerC) return { design: without, status: 'single' }
  if (!part || !mirror || (!part.type && !partner)) return { design: moved, status: 'single' }
  const rotation = mirroredRotation(part, facing)
  if (!canPlaceHLGPart(hull, without, part, mirror, rotation, source.weaponSlot, source.mountHeight, source.barrels)) {
    return { design: partner ? design : moved, status: 'blocked' }
  }
  if (partner) {
    const components = moved.components.map(c => c === partner ? { ...c, cell: mirror, rotation } : c)
    return { design: { ...design, components }, status: 'paired' }
  }
  const instanceId = preview ? MIRROR_PREVIEW_ID : makeComponent(part, mirror, rotation, source.weaponSlot).instanceId
  const copy = { ...source, cell: mirror, rotation, instanceId }
  return { design: { ...design, components: [...moved.components, copy] }, status: 'added' }
}

/** Both the copy cursor and the committed edit check the second footprint with the first in place. */
export function placementMate(hull: HullCatalogEntry, design: HLGDesign, first: HLGComponentInstance) {
  const cell = mirroredPlacementCell(hull, first.cell)
  const part = HLG_PART_BY_ID[first.partId]
  if (!cell || !part) return
  const rotation = mirroredRotation(part, first.rotation)
  const base = { ...design, components: [...design.components, first] }
  const valid = canPlaceHLGPart(hull, base, part, cell, rotation, first.weaponSlot, first.mountHeight, first.barrels)
  return { valid, component: { ...first, instanceId: MIRROR_PREVIEW_ID, cell, rotation } }
}

/** A mirrored pair is one edit and shares its selected combat weapon slot. */
export function makePlacementComponents(hull: HullCatalogEntry, design: HLGDesign, part: HLGPartDefinition, cell: HLGCell, rotation: HLGRotation, weaponSlot?: number, mirrored = true, mountHeight = 0) {
  mountHeight = isGunMount(part.type) ? normalizedMountHeight(mountHeight) : 0
  if (!canPlaceHLGPart(hull, design, part, cell, rotation, weaponSlot, mountHeight)) return []
  const barrels = slotBarrels(design, part, weaponSlot)
  const components = [{ ...makeComponent(part, cell, rotation, weaponSlot), mountHeight, barrels }]
  const mate = mirrored && placementMate(hull, design, components[0]!)
  if (mate && mate.valid) {
    components.push({ ...makeComponent(part, mate.component.cell, mate.component.rotation, weaponSlot), mountHeight, barrels })
  }
  return components
}
