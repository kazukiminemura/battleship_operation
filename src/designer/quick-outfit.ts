import { starterWeapons } from '../game/data/weapon-catalog'
import { starterMine } from '../game/data/weapon-branches'
import { GUN_MOUNT_HEIGHTS } from '../game/data/gun-mount-geometry'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { nextAvailableWeaponSlot } from './hlg-slots'
import { designerLayerForPart } from './design-placement'
import { barrelsInterfere, bodiesInterfere, gunClearance } from './gun-clearance'
import {
  calculateHLGStats, depthMount, mountedWeight, slotBarrels, componentRect, HLG_PART_BY_ID, hlgCellIsInsideHull, hlgDesignToLoadout, hlgGridSpec, placementRotation,
  type HLGComponentInstance, type HLGDesign, type HLGPartDefinition,
} from './hlg-system'

export type QuickRole = 'gun' | 'torpedo' | 'aa' | 'mine'
export type QuickOutfitResult = { design: HLGDesign; added: HLGComponentInstance } | { reason: string }

export function starterPartId(role: QuickRole) {
  return role === 'mine' ? starterMine : 'part.weapon.' + starterWeapons[role].id
}

/** Match an installed weapon group first. New groups use only starting equipment. */
export function quickOutfit(hull: HullCatalogEntry, design: HLGDesign, role: QuickRole, allowStarterFallback = true, available?: HLGPartDefinition[]): QuickOutfitResult {
  const stats = calculateHLGStats(hull, design)
  if (!stats.canDeploy) return { reason: stats.warnings[0] ?? '設計を確認してください' }
  const groups = new Map<string, number>()
  for (const component of design.components) {
    if (component.weaponSlot == null) continue
    const part = HLG_PART_BY_ID[component.partId]
    if (available && (!part || !available.includes(part))) continue
    const matches = role === 'mine' ? component.partId === starterMine : part?.type === role && part.weaponFamily !== '機雷兵装' && !depthMount(part)
    if (matches && !groups.has(component.partId)) {
      groups.set(component.partId, component.weaponSlot)
    }
  }
  const free = nextAvailableWeaponSlot(design.components)
  const starter = starterPartId(role)
  if ((allowStarterFallback || !groups.size) && free != null && !groups.has(starter) &&
    (!available || available.includes(HLG_PART_BY_ID[starter]!))) groups.set(starter, free)
  if (!groups.size) return { reason: free == null ? '兵装枠が満杯です。使わない兵装を外してください' : '使用できる兵装がありません' }

  let serial = design.components.length + 1
  while (design.components.some(c => c.instanceId === `quick.${serial}`)) serial++
  let reason = '重量に余裕がありません'
  for (const [partId, slot] of groups) {
    const part = HLG_PART_BY_ID[partId]!
    if (stats.totalWeight + mountedWeight(part, slotBarrels(design, part, slot)) > stats.maxWeight) continue
    const result = place(hull, design, part, slot, `quick.${serial}`)
    if (result) return result
    reason = '干渉せずに設置できる空きがありません'
  }
  return { reason }
}

function place(hull: HullCatalogEntry, design: HLGDesign, part: HLGPartDefinition, slot: number, instanceId: string) {
  const spec = hlgGridSpec(hull)
  const barrels = slotBarrels(design, part, slot)
  const deck = design.components.flatMap(component => {
    const p = HLG_PART_BY_ID[component.partId]
    if (!p || designerLayerForPart(p) === 'internal') return []
    return [{ rect: componentRect(component, p), clearance: gunClearance(component, p, hull, spec) }]
  })
  // Centreline torpedo mounts near the bow can launch mines straight ahead.
  const forward = part.type === 'gun' || part.partId === starterMine
  const offset = forward ? 0 : Math.max(0, Math.floor((spec.beamCells - part.footprint.w) / 2))
  const priority = (c: number) => Math.abs(Math.abs(c - spec.centerC) - offset)
  const columns = Array.from({ length: spec.cols }, (_, i) => i).sort((a, b) => priority(a) - priority(b))
  const preferred = spec.topR + Math.round(spec.lengthCells * (forward ? .2 : .5))
  const rows = Array.from({ length: spec.rows }, (_, i) => i).sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred))
  const heights = part.type === 'gun' ? GUN_MOUNT_HEIGHTS : [0]
  for (const mountHeight of heights) for (const c of columns) for (const r of rows) {
    const cell = { c, r }
    if (!hlgCellIsInsideHull(hull, cell)) continue
    const added: HLGComponentInstance = {
      instanceId, partId: part.partId, category: 'weapon', cell, barrels, weaponSlot: slot, mountHeight,
      rotation: part.partId === starterMine ? 0 : placementRotation(spec, part, cell),
    }
    // Reject obvious collisions before validating every pair on the whole ship.
    const { left, top, w, h } = componentRect(added, part)
    if (deck.some(({ rect }) => left < rect.left + rect.w && left + w > rect.left &&
      top < rect.top + rect.h && top + h > rect.top)) continue
    const gun = gunClearance(added, part, hull, spec)
    if (deck.some(({ clearance }) => bodiesInterfere(gun, clearance) || barrelsInterfere(gun, clearance))) continue
    const next = { ...design, components: [...design.components, added] }
    if (!calculateHLGStats(hull, next).canDeploy) continue
    const weapon = hlgDesignToLoadout(hull, next).find(w => w.mounts?.some(m =>
      m.instanceId === instanceId && m.firingArc && m.firingArc.width > 0))
    if (weapon && weapon.ammo > 0) return { design: next, added }
  }
}
