import { gallerySection } from '../game/data/yamato-aa'
import { hullById, type HullCatalogEntry } from '../game/data/hull-catalog'
import { designerLayerForPart } from './design-placement'
import { gunClearance } from './gun-clearance'
import {
  HLG_PART_BY_ID,
  componentRect,
  hlgGridSpec,
  type HLGCell,
  type HLGComponentInstance,
  type HLGDesign,
  type HLGPartDefinition,
  type HLGRotation,
} from './hlg-system'

/** The prototype's integral AA and supporting decks move with their parent.
 * Keep their asymmetric overhangs out of the placement footprint. */
export function componentSelection(component: HLGComponentInstance, part: HLGPartDefinition, hull?: HullCatalogEntry) {
  const rect = componentRect(component, part)
  if (!gallerySection(part.partId, component.factoryGallery) || !hull) return { ...rect, rise: 0 }
  const { decks, body } = gunClearance(component, part, hull, hlgGridSpec(hull))
  if (!decks?.length || !body) return { ...rect, rise: 0 }
  const left = Math.min(rect.left, ...decks.map(d => d.x))
  const top = Math.min(rect.top, ...decks.map(d => d.y))
  const w = Math.max(rect.left + rect.w, ...decks.map(d => d.x + d.w)) - left
  const h = Math.max(rect.top + rect.h, ...decks.map(d => d.y + d.l)) - top
  const rise = Math.max(...decks.map(d => d.z + d.h)) - body.z
  return { left, top, w, h, rise }
}

// Keep green vacancy hints off the visible hardware as well as its mounting cells.
// Individual tubes leave the gaps between them available.
export function deckOccupancy(component: HLGComponentInstance, part: HLGPartDefinition, hull: HullCatalogEntry) {
  const cells = componentRect(component, part)
  const { body, barrels, decks } = gunClearance(component, part, hull, hlgGridSpec(hull))
  if (!body) return [cells]
  return [cells, ...[body, ...barrels, ...(decks ?? [])].map(box => ({
    left: box.x, top: box.y, w: box.w, h: box.l,
  }))]
}

export function componentAtCell(design: HLGDesign, cell: HLGCell, layer: 'deck' | 'internal'): HLGComponentInstance | null {
  const hull = hullById.get(design.hullTemplateId)
  return design.components.find(component => {
    const part = HLG_PART_BY_ID[component.partId]
    if (!part || part.category === 'aux') return false
    if (designerLayerForPart(part) !== layer) return false
    const rect = componentSelection(component, part, hull)
    return cell.c >= Math.floor(rect.left) && cell.c < Math.ceil(rect.left + rect.w) && cell.r >= Math.floor(rect.top) && cell.r < Math.ceil(rect.top + rect.h)
  }) ?? null
}

export function nextRotation(rotation: HLGRotation): HLGRotation {
  return rotation === 0 ? 90 : rotation === 90 ? 180 : rotation === 180 ? 270 : 0
}
