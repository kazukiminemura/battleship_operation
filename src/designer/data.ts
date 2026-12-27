import type { CampaignProgress } from '../game/campaign/progress'
import { canUseHull } from '../game/campaign/hull-research'
import { hasLevel } from '../game/campaign/equipment'
import { rocketDepth } from '../game/data/weapon-branches'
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

import {
  legacyDesignKey, oldLayoutKey, previousDesignKey, storageKeyForSlot, type DesignSaveSlot,
} from '../game/storage/save-keys'

export { getHullsByClass }
export {
  DESIGN_SAVE_SLOTS, type DesignSaveSlot, designKey as STORAGE_KEY,
  previousDesignKey as PREVIOUS_STORAGE_KEY, legacyDesignKey as LEGACY_STORAGE_KEY,
} from '../game/storage/save-keys'

/** Preserve relative spacing and centre the existing layout on a larger grid. */
export function enlargeDesign(from: HullCatalogEntry, to: HullCatalogEntry, design: HLGDesign) {
  if (from.shipType !== to.shipType || design.hullTemplateId !== from.templateId) return null
  const source = hlgGridSpec(from)
  const target = hlgGridSpec(to)
  if (target.lengthM <= source.lengthM || target.beamM <= source.beamM) return null
  const next = cloneHLGDesign(design)
  next.hullTemplateId = to.templateId
  for (const part of next.components) {
    delete part.factoryGallery
    if (part.category === 'aux') continue
    part.cell.c += target.centerC - source.centerC
    part.cell.r += Math.round((target.rows - source.rows) / 2)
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

export interface DesignSlotInfo {
  slot: DesignSaveSlot
  raw: string | null
  name: string
  design?: HLGDesign
  blocked?: string
}

// Older destroyers shipped with a free centreline launcher at y = -0.94 in slot 6.
// Only remove that old default from the working copy, never write during a read.
function restoreBlueprint(hull: HullCatalogEntry, design: HLGDesign, progress?: CampaignProgress) {
  const restored = normalizeHLGDesign(hull, design)
  if (hull.shipType !== 'destroyer' || !progress || hasLevel(progress.equipment, rocketDepth)) return restored
  const { centerC, topR, lengthCells } = hlgGridSpec(hull)
  const bowRow = Math.round(topR - .5 + .03 * (lengthCells - 1))
  restored.components = restored.components.filter(c => !(
    c.partId === rocketDepth && c.weaponSlot === 5 && c.cell.c === centerC && c.cell.r === bowRow
  ))
  return restored
}

/** Inspect the actual slot. A fallback starter design must never look like a saved ship. */
export function inspectDesignSlot(slot: DesignSaveSlot, progress: CampaignProgress): DesignSlotInfo {
  let raw: string | null
  try { raw = readRawDesignSlot(slot) } catch {
    return { slot, raw: null, name: '利用不可', blocked: '保存領域にアクセスできません' }
  }
  if (raw === null) return { slot, raw, name: '空き' }
  const invalid = { slot, raw, name: '読込できない設計図' }
  try {
    const saved = JSON.parse(raw) as SavedDesignerState | null
    const design = saved?.design
    const hull = design && hullById.get(design.hullTemplateId)
    if (!hull) return invalid
    const name = hull.name
    if (!canUseHull(progress, hull)) return { slot, raw, name, blocked: '未開発の船体を保護しています' }
    if (design.shipClass !== hull.shipType || !Array.isArray(design.components)) return invalid
    return { slot, raw, name, design: restoreBlueprint(hull, design, progress) }
  } catch {
    return invalid
  }
}

export function saveDesign(
  design: HLGDesign, slot: DesignSaveSlot = 1, access: number | CampaignProgress = Infinity,
  canReplace?: (saved: HLGDesign) => boolean, expectedRaw?: string | null,
): boolean {
  let raw: string | null
  try { raw = readRawDesignSlot(slot) } catch { return false }
  // A different tab may have written to the slot while the confirmation was open.
  if (expectedRaw !== undefined && raw !== expectedRaw) return false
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

export function loadDesignerState(hull: HullCatalogEntry, slot: DesignSaveSlot = 1, progress?: CampaignProgress): SavedDesignerState {
  try {
    const raw = readRawDesignSlot(slot)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedDesignerState>
      if (parsed.design?.hullTemplateId === hull.templateId) return { design: restoreBlueprint(hull, parsed.design, progress) }
    }

    const legacyRaw = localStorage.getItem(legacyDesignKey)
    if (legacyRaw) return { design: migrateLegacyDesignerState(hull, JSON.parse(legacyRaw)) }
  } catch {
    // Fall back below.
  }
  return { design: defaultHLGDesign(hull) }
}

function readRawDesignSlot(slot: DesignSaveSlot): string | null {
  const current = localStorage.getItem(storageKeyForSlot(slot))
  if (current || slot !== 1) return current
  return localStorage.getItem(previousDesignKey) ?? localStorage.getItem(oldLayoutKey)
}
