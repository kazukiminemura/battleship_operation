import type { CampaignProgress } from '../game/campaign/progress'
import { canUseHull } from '../game/campaign/hull-research'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { getHullsByClass, hullById } from '../game/data/hull-catalog'
import type { WeaponTemplate } from '../game/data/masterdata'
import {
  calculateHLGStats,
  cloneHLGDesign,
  hlgGridSpec,
  HLG_PART_BY_ID,
  findNearestValidCell,
  defaultHLGDesign,
  hlgDesignToLoadout,
  migrateLegacyDesignerState,
  normalizeHLGDesign,
  towerMountFromHLG,
  type HLGDesign,
} from './hlg-system'
import type { PrepResult, SavedDesignerState } from './types'

export { getHullsByClass }

export const STORAGE_KEY = 'battleship-freeform-designer-v1'
export const PREVIOUS_STORAGE_KEY = 'battleship-freeform-designer-legacy-v1'
const OLD_LAYOUT_STORAGE_KEY = 'battleship-hlg-designer-v1'
export const LEGACY_STORAGE_KEY = 'battleship-designer-v1'
export const DESIGN_SAVE_SLOTS = [1, 2, 3, 4] as const
export type DesignSaveSlot = typeof DESIGN_SAVE_SLOTS[number]

/** Preserve relative spacing and centre the existing layout on a larger grid. */
export function enlargeDesign(from: HullCatalogEntry, to: HullCatalogEntry, design: HLGDesign) {
  if (from.shipType !== to.shipType || design.hullTemplateId !== from.templateId) return null
  const source = hlgGridSpec(from)
  const target = hlgGridSpec(to)
  if (target.lengthM <= source.lengthM || target.beamM <= source.beamM) return null
  const next = cloneHLGDesign(design)
  next.hullTemplateId = to.templateId
  for (const part of next.components) {
    if (part.category === 'aux') continue
    part.cell.c += target.centerC - source.centerC
    part.cell.r += Math.round((target.lengthCells - source.lengthCells) / 2)
  }
  if (calculateHLGStats(to, next).canDeploy) return next
  // New hull proportions can change turret clearances even at the same grid spacing.
  const placements = next.components
  next.components = []
  for (const c of placements) {
    const part = HLG_PART_BY_ID[c.partId]
    if (!part) return null
    if (part.category === 'aux') {
      next.components.push(c)
      continue
    }
    const cell = findNearestValidCell(to, next, part, c.cell, c.rotation, c.weaponSlot, c.mountHeight, c.barrels)
    if (!cell) return null
    next.components.push({ ...c, cell })
  }
  return calculateHLGStats(to, next).canDeploy ? next : null
}

export function createDesignForHull(hull: HullCatalogEntry, preferred?: HLGDesign | null): HLGDesign {
  if (preferred && preferred.hullTemplateId === hull.templateId) return normalizeHLGDesign(hull, preferred)
  return defaultHLGDesign(hull)
}

export function createDesignFromPrepResult(result: PrepResult | null | undefined): HLGDesign | null {
  if (!result) return null
  if (result.hlgDesign) {
    const hull = hullById.get(result.templateId ?? '')
    return hull ? normalizeHLGDesign(hull, result.hlgDesign) : cloneHLGDesign(result.hlgDesign)
  }
  const hull = hullById.get(result.templateId ?? '')
  if (!hull) return null
  return defaultHLGDesign(hull)
}

export function calcStats(design: HLGDesign, hull: HullCatalogEntry) {
  return calculateHLGStats(hull, design)
}

export function designToLoadout(design: HLGDesign, hull: HullCatalogEntry): WeaponTemplate[] {
  return hlgDesignToLoadout(hull, design)
}

export function designTowerMount(hull: HullCatalogEntry, design: HLGDesign): { x: number; y: number } {
  return towerMountFromHLG(hull, design)
}

export function saveDesign(design: HLGDesign, slot: DesignSaveSlot = 1, access: number | CampaignProgress = Infinity, canReplace?: (saved: HLGDesign) => boolean): boolean {
  // Deployment autosaves to the active slot, even when its old hull is now hidden.
  let raw: string | null
  try { raw = readRawDesignSlot(slot) } catch { return false }
  if (raw) {
    try {
      const saved = JSON.parse(raw) as Partial<SavedDesignerState>
      const hull = hullById.get(saved.design?.hullTemplateId ?? '')
      if (hull && (typeof access === 'number' ? hull.minStage > access : !canUseHull(access, hull))) return false
      if (saved.design && canReplace && !canReplace(saved.design)) return false
    } catch {
      // A malformed slot can still be replaced.
    }
  }
  try {
    localStorage.setItem(storageKeyForSlot(slot), JSON.stringify({ design }))
    return true
  } catch {
    return false
  }
}

export function savedHullIndex(hulls: HullCatalogEntry[], slot: DesignSaveSlot) {
  try {
    const saved = JSON.parse(readRawDesignSlot(slot) ?? 'null') as SavedDesignerState | null
    return hulls.findIndex(h => h.templateId === saved?.design?.hullTemplateId)
  } catch {
    return -1
  }
}

export function loadDesignerState(hull: HullCatalogEntry, slot: DesignSaveSlot = 1): SavedDesignerState {
  try {
    const raw = readRawDesignSlot(slot)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedDesignerState>
      if (parsed.design?.hullTemplateId === hull.templateId) return { design: normalizeHLGDesign(hull, parsed.design) }
    }

    const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY)
    if (legacyRaw) return { design: migrateLegacyDesignerState(hull, JSON.parse(legacyRaw)) }
  } catch {
    // Fall back below.
  }
  return { design: defaultHLGDesign(hull) }
}

function storageKeyForSlot(slot: DesignSaveSlot): string {
  return slot === 1 ? STORAGE_KEY : `${STORAGE_KEY}:slot-${slot}`
}

function readRawDesignSlot(slot: DesignSaveSlot): string | null {
  const current = localStorage.getItem(storageKeyForSlot(slot))
  if (current || slot !== 1) return current
  return localStorage.getItem(PREVIOUS_STORAGE_KEY) ?? localStorage.getItem(OLD_LAYOUT_STORAGE_KEY)
}
