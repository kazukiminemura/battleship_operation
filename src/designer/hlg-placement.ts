import { isMachinery } from './design-area'
import { designHullSize } from '../game/data/hull-size'
import { bridgeShape } from '../game/data/bridge-shape'
import {
  gunClearance, weaponFitsHull, cellToMount, obstructsLaunch, barrelsInterfere, bodiesInterfere,
} from './gun-clearance'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { MAX_WEAPON_SLOTS } from '../game/simulation/types'
import { firingArcForWeapon } from '../game/simulation/firing-arcs'
import type { HLGDesign, HLGComponentInstance, HLGPartDefinition, HLGCell, HLGRotation } from './hlg-types'
import {
  hlgGridSpec, componentRect, turretRing, depthMount, hlgCellZones, placementRotation,
  hlgCellIsInsideHull, clamp,
} from './hlg-grid'
import { fitsHullClass, HLG_PART_BY_ID } from './hlg-parts'
import { calculateWeight } from './hlg-armor'
import { makeComponent, slotBarrels, nextAvailableWeaponSlot } from './hlg-slots'

export const MAX_AUX_SLOTS = 8

/** Reserve saved positions first, then fill gaps in save order. Keep legacy overflow removable. */
export function auxiliarySlots(design: HLGDesign): (HLGComponentInstance | undefined)[] {
  const slots = Array<HLGComponentInstance | undefined>(MAX_AUX_SLOTS).fill(undefined)
  const pending: HLGComponentInstance[] = []
  for (const item of design.components) {
    if (HLG_PART_BY_ID[item.partId]?.category !== 'aux') continue
    const slot = item.auxSlot
    if (slot != null && Number.isInteger(slot) && slot >= 0 && slot < MAX_AUX_SLOTS && !slots[slot]) {
      slots[slot] = item
    } else {
      pending.push(item)
    }
  }
  let next = 0
  for (const item of pending) {
    while (slots[next]) next++
    slots[next++] = item
  }
  return slots
}

export function equipAuxiliary(hull: HullCatalogEntry, design: HLGDesign, part: HLGPartDefinition, auxSlot?: number): HLGDesign {
  if (part.category !== 'aux' || !fitsHullClass(part, hull)) return design
  const previous = part.seriesId && design.components.find(c => HLG_PART_BY_ID[c.partId]?.seriesId === part.seriesId)
  if (previous && (previous.partId === part.partId || auxSlot !== undefined)) return design
  const slots = auxiliarySlots(design)
  const slot = previous ? slots.indexOf(previous) : auxSlot ?? slots.indexOf(undefined)
  if (!Number.isInteger(slot) || slot < 0 || slot >= MAX_AUX_SLOTS || (!previous && slots[slot])) return design
  const components = previous
    ? design.components.map(c => c === previous ? { ...c, partId: part.partId, auxSlot: slot } : c)
    : [...design.components, { ...makeComponent(part, { c: 0, r: 0 }, 0), auxSlot: slot }]
  const next = { ...design, components }
  return calculateWeight(hull, next) <= designHullSize(hull.templateId).maxWeight ? next : design
}

// Nuclear units supply steam while retaining their standalone drive and drawing layer.
export function equipmentCategory(part: HLGPartDefinition) {
  return part.engineType === 'nuclear' ? 'boiler' : part.category
}

function modelGroup(part: HLGPartDefinition) {
  const category = equipmentCategory(part)
  // Only national models have a dedicated forward or aft station.
  if (category === 'bridge' && part.seriesId) return bridgeShape(part.partId)?.rear ? 'aftBridge' : 'forwardBridge'
  if (category === 'funnel' || category === 'boiler') return category
  return part.engineType
}

export function modelRestriction(design: HLGDesign, candidate: HLGPartDefinition) {
  const group = modelGroup(candidate)
  if (!group) return
  for (const item of design.components) {
    const installed = HLG_PART_BY_ID[item.partId]
    if (installed && modelGroup(installed) === group && installed.partId !== candidate.partId) {
      return `${installed.name}と併用できません。先に${installed.name}を外してください`
    }
  }
}

export function validateHLGDesign(hull: HullCatalogEntry, design: HLGDesign): string[] {
  const warnings: string[] = []
  const spec = hlgGridSpec(hull)
  const placements = design.components
    .map(component => ({ component, part: HLG_PART_BY_ID[component.partId] }))
    .filter((item): item is { component: HLGComponentInstance; part: HLGPartDefinition } => !!item.part)
  const weaponSlots = new Map<number, string>()
  const installedModels = new Map<string, HLGPartDefinition>()
  for (const { component, part } of placements) {
    const group = modelGroup(part)
    if (group) {
      const previous = installedModels.get(group)
      if (!previous) installedModels.set(group, part)
      else if (part.partId !== previous.partId) warnings.push(`${previous.name}と${part.name}は併用できません。型式を統一してください`)
    }
    if (!part.type) continue
    const slot = component.weaponSlot
    if (slot == null || slot < 0 || slot >= MAX_WEAPON_SLOTS) {
      warnings.push(`${part.name}の兵装スロットが不正です`)
      continue
    }
    const slotPart = weaponSlots.get(slot)
    if (slotPart && slotPart !== part.partId) warnings.push(`兵装スロット${slot + 1}に複数種類の兵装があります`)
    weaponSlots.set(slot, part.partId)
  }
  const auxiliarySeries = new Map<string, string>()
  if (placements.filter(({ part }) => part.category === 'aux').length > MAX_AUX_SLOTS) {
    warnings.push(`補助兵装は${MAX_AUX_SLOTS}基までです。超過分を外してください`)
  }
  for (const { component, part } of placements) {
    if (!fitsHullClass(part, hull)) warnings.push(`${part.name}はこの艦種に搭載できません`)
    if (part.category === 'aux') {
      if (part.seriesId) {
        // Designs saved before numbered research could carry several identical originals.
        const previous = auxiliarySeries.get(part.seriesId)
        if (previous && (previous !== part.seriesId || part.partId !== part.seriesId)) {
          warnings.push(`${part.name}と同系統の補助兵装は1基までです`)
        }
        auxiliarySeries.set(part.seriesId, part.partId)
      }
      continue
    }
    if (!isPlacementInsideHull(hull, component, part)) warnings.push(`${part.name}が船体外にはみ出しています`)
    if (!isZoneAllowed(hull, component, part)) {
      warnings.push(isMachinery(part.category) || part.category === 'bridge'
        ? `${part.name}の配置区画は船体中央部${part.allowedZones.includes('aft') ? '・後部' : ''}のみです`
        : `${part.name}の配置区画が不正です`)
    }
  }
  const checked = placements.filter(p => p.part.category !== 'aux').map(p => ({
    ...p, clearance: gunClearance(p.component, p.part, hull, spec),
    rect: componentRect(p.component, p.part), ring: turretRing(p.component, p.part),
  }))
  for (const [i, a] of checked.entries()) {
    // Pivot-mounted weapons still use their full geometry for collisions.
    if (hull.shipType === 'cruiser' && a.clearance.decks?.some(deck => !weaponFitsHull(hull, spec, deck))) {
      warnings.push(a.part.name + 'の対空砲座が船体外にはみ出します（船体中央へ移動）')
    }
    if (a.part.deckSupport === 'base' && a.clearance.body && !weaponFitsHull(hull, spec, a.clearance.body, a.ring)) {
      warnings.push(`${a.part.name}の${a.ring ? '砲台下部' : '台座'}が船体外にはみ出します（船体中央へ移動）`)
    }
    const depth = depthMount(a.part)
    if (depth && a.clearance.body) {
      const { c, r } = a.component.cell
      const mount = cellToMount(c, r, spec)
      const side = Math.abs(firingArcForWeapon('torpedo', mount).center) === Math.PI / 2
      if (depth === 'stern' && mount.y <= .5) warnings.push(`${a.part.name}は艦尾に配置してください`)
      else if (depth === 'rocket' && !side && !hlgCellZones(hull, a.component.cell).includes('fore')) warnings.push(`${a.part.name}は艦首か舷側に配置してください`)
      else {
        const direction = placementRotation(spec, a.part, a.component.cell)
        if (direction !== a.component.rotation) warnings.push(`${a.part.name}は投射方向に合わせて配置してください`)
        const blocker = checked.find(b => a !== b && obstructsLaunch(a.clearance.body!, direction, b.clearance, spec))
        if (blocker) warnings.push(`${a.part.name}の投射方向が${blocker.part.name}で塞がれています`)
      }
    }
    for (let j = i + 1; j < checked.length; j++) {
      const b = checked[j]
      if (!b) continue
      if (!componentsBlockEachOther(a.component, b.component)) {
        const [gun, machine] = a.ring ? [a, b] : [b, a]
        if (gun.ring && rectsOverlap(gun.ring, machine.rect)) {
          warnings.push(`${gun.part.name}の旋回部が${machine.part.name}と干渉しています（位置を変更）`)
        }
        continue
      }
      if (barrelsInterfere(a.clearance, b.clearance)) {
        warnings.push(`${a.part.name}と${b.part.name}の砲身・発射管が干渉しています（砲台高・向き・位置を変更）`)
      }
      if (rectsOverlap(a.rect, b.rect) || bodiesInterfere(a.clearance, b.clearance)) {
        warnings.push(`${a.part.name}と${b.part.name}が重なっています`)
      }
    }
  }
  return [...new Set(warnings)]
}

export function canPlaceHLGPart(...args: Parameters<typeof placementIssue>): boolean {
  return placementIssue(...args) === undefined
}

export function placementIssue(hull: HullCatalogEntry, design: HLGDesign, part: HLGPartDefinition, cell: HLGCell, rotation: HLGRotation, weaponSlot?: number, mountHeight = 0, barrels = slotBarrels(design, part, weaponSlot), factoryGallery = false): string | undefined {
  if (part.category === 'aux') return '補助兵装は専用スロットに装備してください'
  const component = { ...makeComponent(part, cell, rotation, weaponSlot), mountHeight, barrels, factoryGallery }
  const temp = { ...design, components: [...design.components, component] }
  const issue = validateHLGDesign(hull, temp)[0]
  if (issue) return issue
  if (calculateWeight(hull, temp) > designHullSize(hull.templateId).maxWeight) return '重量が上限を超えます'
}

export function findNearestValidCell(hull: HullCatalogEntry, design: HLGDesign, part: HLGPartDefinition, preferred: HLGCell, rotation?: HLGRotation, weaponSlot = nextAvailableWeaponSlot(design.components), mountHeight = 0, barrels = slotBarrels(design, part, weaponSlot), factoryGallery = false): HLGCell | null {
  const spec = hlgGridSpec(hull)
  if (part.category === 'aux') return null
  const clamped = { c: clamp(preferred.c, 0, spec.cols - 1), r: clamp(preferred.r, 0, spec.rows - 1) }
  const candidates: HLGCell[] = []
  // Saved machinery can be farther than the normal search radius from midships.
  const machinery = isMachinery(part.category) || part.category === 'bridge'
  const radius = machinery ? spec.rows : 24
  for (let r = Math.max(0, clamped.r - radius); r <= Math.min(spec.rows - 1, clamped.r + radius); r++) {
    if (machinery && !hlgCellZones(hull, { c: spec.centerC, r }).some(zone =>
      (zone === 'mid' || zone === 'aft') && part.allowedZones.includes(zone))) continue
    for (let c = Math.max(0, clamped.c - 24); c <= Math.min(spec.cols - 1, clamped.c + 24); c++) {
      candidates.push({ c, r })
    }
  }
  const distance = (cell: HLGCell) => (cell.r - clamped.r) ** 2 + (cell.c - clamped.c) ** 2
  candidates.sort((a, b) => distance(a) - distance(b))
  return candidates.find(cell => canPlaceHLGPart(hull, design, part, cell, rotation ?? placementRotation(spec, part, cell), weaponSlot, mountHeight, barrels, factoryGallery)) ?? null
}

export function isPlacementInsideHull(hull: HullCatalogEntry, component: HLGComponentInstance, part: HLGPartDefinition): boolean {
  const rect = componentRect(component, part)
  for (let r = Math.floor(rect.top); r < Math.ceil(rect.top + rect.h); r++) {
    for (let c = Math.floor(rect.left); c < Math.ceil(rect.left + rect.w); c++) {
      if (!hlgCellIsInsideHull(hull, { c, r }, !part.type)) return false
    }
  }
  return true
}

export function isZoneAllowed(hull: HullCatalogEntry, component: HLGComponentInstance, part: HLGPartDefinition): boolean {
  const rect = componentRect(component, part)
  const hasLengthLimit = part.allowedZones.some(zone => zone === 'fore' || zone === 'mid' || zone === 'aft')
  for (let r = Math.floor(rect.top); r < Math.ceil(rect.top + rect.h); r++) {
    for (let c = Math.floor(rect.left); c < Math.ceil(rect.left + rect.w); c++) {
      const zones = hlgCellZones(hull, { c, r })
      if (hasLengthLimit && !zones.some(zone => (zone === 'fore' || zone === 'mid' || zone === 'aft') && part.allowedZones.includes(zone))) return false
      if (!zones.some(zone => part.allowedZones.includes(zone))) return false
    }
  }
  return true
}

export function rectsOverlap(a: { left: number; top: number; w: number; h: number }, b: { left: number; top: number; w: number; h: number }): boolean {
  return a.left < b.left + b.w && a.left + a.w > b.left && a.top < b.top + b.h && a.top + a.h > b.top
}

function componentsBlockEachOther(a: HLGComponentInstance, b: HLGComponentInstance): boolean {
  return componentLayer(a) === componentLayer(b)
}

function componentLayer(component: HLGComponentInstance): 'internal' | 'deck' {
  return component.category === 'boiler' || component.category === 'turbine' ? 'internal' : 'deck'
}
