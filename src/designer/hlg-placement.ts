import { aircraftDeckStart } from '../game/rendering/yamato-deck'
import { runwayEnd } from '../game/rendering/national-fittings'
import { starterSensors } from '../game/data/equipment-series'
import { SHIP_SHAPES } from '../game/data/ship-dimensions'
import { MOUNT_LENGTH_SCALE, MOUNT_BEAM_SCALE } from '../game/rendering/weapon-model'
import { isMachinery } from './design-area'
import { designHullSize } from '../game/data/hull-size'
import { bridgeShape } from '../game/data/bridge-shape'
import {
  gunClearance, weaponFitsHull, cellToMount, obstructsLaunch, barrelsInterfere, bodiesInterfere,
} from './gun-clearance'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { MAX_WEAPON_SLOTS } from '../game/simulation/types'
import { firingArcForWeapon } from '../game/simulation/firing-arcs'
import type { HLGDesign, HLGComponentInstance, HLGPartDefinition, HLGCell, HLGRotation, HLGGridSpec } from './hlg-types'
import {
  hlgGridSpec, componentRect, turretRing, depthMount, hlgCellZones, placementRotation,
  hlgCellIsInsideHull, clamp,
} from './hlg-grid'
import { fitsHullClass, HLG_PART_BY_ID } from './hlg-parts'
import { calculateWeight, isVitalPart } from './hlg-armor'
import { makeComponent, mountedWeight, slotBarrels, nextAvailableWeaponSlot } from './hlg-slots'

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

const exclusiveAuxiliaries: [string, string][] = [
  ['part.aux.charm', 'part.aux.em-barrier'],
  ['part.aux.bargain', 'part.aux.ammo-magazine'],
  ['part.aux.drain', 'part.aux.radio-jammer'],
  ['part.aux.aegis-basic', 'part.aux.aegis'],
  ['part.aux.auto-loader', 'part.aux.infinite-loader'],
  ['part.aux.fantasy-radar', 'part.aux.satellite-vision'],
]
for (const sensor of starterSensors) exclusiveAuxiliaries.push([sensor, 'part.aux.sonar'])

function auxiliaryWarning(part: HLGPartDefinition, installed: (id: string) => HLGPartDefinition | undefined) {
  const series = part.seriesId ?? part.partId
  for (const [a, b] of exclusiveAuxiliaries) {
    const other = series === a ? installed(b) : series === b ? installed(a) : undefined
    if (other) return `${part.name}と${other.name}は併用できません`
  }
}

export function auxiliaryConflict(slots: ReturnType<typeof auxiliarySlots>, part: HLGPartDefinition, replaced?: HLGComponentInstance) {
  return auxiliaryWarning(part, id => {
    const item = slots.find(c => c && c !== replaced && (HLG_PART_BY_ID[c.partId]?.seriesId ?? c.partId) === id)
    return item && HLG_PART_BY_ID[item.partId]
  })
}

export function equipAuxiliary(hull: HullCatalogEntry, design: HLGDesign, part: HLGPartDefinition, auxSlot?: number): HLGDesign {
  if (part.category !== 'aux' || !fitsHullClass(part, hull)) return design
  const slots = auxiliarySlots(design)
  if (auxiliaryConflict(slots, part)) return design
  const previous = part.seriesId && design.components.find(c => HLG_PART_BY_ID[c.partId]?.seriesId === part.seriesId)
  if (previous && (previous.partId === part.partId || auxSlot !== undefined)) return design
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
  if (category === 'bridge') return bridgeShape(part.partId)?.rear ? 'aftBridge' : 'forwardBridge'
  if (category === 'funnel' || category === 'boiler') return category
  return part.engineType
}

function bridgeLimit(group: ReturnType<typeof modelGroup>) {
  if (group === 'forwardBridge') return '前艦橋は1基までです'
  if (group === 'aftBridge') return '後艦橋は1基までです'
}

export function modelRestriction(design: HLGDesign, candidate: HLGPartDefinition) {
  const group = modelGroup(candidate)
  if (!group) return
  for (const item of design.components) {
    const installed = HLG_PART_BY_ID[item.partId]
    if (!installed || modelGroup(installed) !== group) continue
    const limit = bridgeLimit(group)
    if (limit) return limit + '。先に' + installed.name + 'を外してください'
    if (installed.partId !== candidate.partId) {
      return `${installed.name}と併用できません。先に${installed.name}を外してください`
    }
  }
}

export function validateHLGDesign(hull: HullCatalogEntry, design: HLGDesign): string[] {
  return [...new Set(inspectDesign(hull, design).warnings)]
}

function measurePlacement(hull: HullCatalogEntry, spec: HLGGridSpec, component: HLGComponentInstance, part: HLGPartDefinition) {
  return {
    component, part, clearance: gunClearance(component, part, hull, spec),
    rect: componentRect(component, part), ring: turretRing(component, part),
  }
}

type Placement = ReturnType<typeof measurePlacement>

// A scan includes the moving component in the loadout checks, but defers its geometry.
function inspectDesign(hull: HullCatalogEntry, design: HLGDesign, moving?: HLGComponentInstance) {
  const warnings: string[] = []
  const spec = hlgGridSpec(hull)
  const weaponSlots = new Map<number, string>()
  const installedModels = new Map<string, HLGPartDefinition>()
  let auxiliaryCount = 0
  for (const component of design.components) {
    const part = HLG_PART_BY_ID[component.partId]
    if (!part) continue
    if (part.category === 'aux') auxiliaryCount++
    const group = modelGroup(part)
    if (group) {
      const previous = installedModels.get(group)
      const limit = bridgeLimit(group)
      if (!previous) installedModels.set(group, part)
      else if (limit) warnings.push(limit)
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
  const auxiliarySeries = new Map<string, HLGPartDefinition>()
  if (auxiliaryCount > MAX_AUX_SLOTS) {
    warnings.push(`補助兵装は${MAX_AUX_SLOTS}基までです。超過分を外してください`)
  }
  const checked: Placement[] = []
  for (const component of design.components) {
    const part = HLG_PART_BY_ID[component.partId]
    if (!part) continue
    if (!fitsHullClass(part, hull)) warnings.push(`${part.name}はこの艦種に搭載できません`)
    if (part.category === 'aux') {
      const conflict = auxiliaryWarning(part, id => auxiliarySeries.get(id))
      if (conflict) warnings.push(conflict)
      if (part.seriesId) {
        // Designs saved before numbered research could carry several identical originals.
        const previous = auxiliarySeries.get(part.seriesId)?.partId
        if (previous && (previous !== part.seriesId || part.partId !== part.seriesId)) {
          warnings.push(`${part.name}と同系統の補助兵装は1基までです`)
        }
      }
      auxiliarySeries.set(part.seriesId ?? part.partId, part)
      continue
    }
    if (component === moving) continue
    if (!isPlacementInsideHull(hull, component, part)) warnings.push(`${part.name}が船体外にはみ出しています`)
    if (!isZoneAllowed(hull, component, part)) {
      warnings.push(isMachinery(part.category) || part.category === 'bridge'
        ? `${part.name}の配置区画は船体中央部${part.allowedZones.includes('aft') ? '・後部' : ''}のみです`
        : `${part.name}の配置区画が不正です`)
    }
    checked.push(measurePlacement(hull, spec, component, part))
  }
  for (const [i, a] of checked.entries()) {
    checkMount(hull, spec, a, checked, warnings)
    for (let j = i + 1; j < checked.length; j++) interferes(a, checked[j]!, warnings)
  }
  return { warnings, checked }
}

// Keep the launch rails and aircraft clear even before aircraft are assigned.
export function aviationArea(hull: HullCatalogEntry, spec: HLGGridSpec) {
  const end = runwayEnd(hull)
  if (end === undefined && (SHIP_SHAPES[hull.templateId] ?? hull.shipType) !== 'battleship') return undefined
  const pitch = 2 * MOUNT_LENGTH_SCALE / (spec.lengthCells - 1)
  const along = (row: number) => (row - spec.topR) * pitch - MOUNT_LENGTH_SCALE
  return function overlaps(x: number, y: number, w: number, l: number) {
    if (end === undefined) return along(y + l) >= aircraftDeckStart
    // Reserve the port runway around the landing guide at -25% beam.
    const beam = spec.beamCells / (2 * MOUNT_BEAM_SCALE)
    const center = spec.centerC + .5
    return along(y + l) > -end && along(y) < .47 && x < center + .05 * beam && x + w > center - .45 * beam
  }
}

function overlapsAviation(hull: HullCatalogEntry, spec: HLGGridSpec, a: Placement) {
  if (!a.part.type) return false
  const overlaps = aviationArea(hull, spec)
  if (!overlaps) return false
  const { rect, clearance: { body, barrels } } = a
  return overlaps(rect.left, rect.top, rect.w, rect.h) ||
    (body && overlaps(body.x, body.y, body.w, body.l)) ||
    barrels.some(b => overlaps(b.x, b.y, b.w, b.l))
}

function checkMount(hull: HullCatalogEntry, spec: HLGGridSpec, a: Placement, checked: Placement[], warnings: string[]) {
  if (overlapsAviation(hull, spec, a)) warnings.push(a.part.name + 'が航空機配備区画に重なっています')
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
}

function interferes(a: Placement, b: Placement, warnings?: string[]) {
  if (!componentsBlockEachOther(a.component, b.component)) {
    const [gun, machine] = a.ring ? [a, b] : [b, a]
    if (!gun.ring || !rectsOverlap(gun.ring, machine.rect)) return false
    warnings?.push(`${gun.part.name}の旋回部が${machine.part.name}と干渉しています（位置を変更）`)
    return true
  }
  const overlapsCell = rectsOverlap(a.rect, b.rect)
  if (!warnings && overlapsCell) return true
  const barrels = barrelsInterfere(a.clearance, b.clearance)
  if (barrels) warnings?.push(`${a.part.name}と${b.part.name}の砲身・発射管が干渉しています（砲台高・向き・位置を変更）`)
  const overlap = overlapsCell || bodiesInterfere(a.clearance, b.clearance)
  if (overlap) warnings?.push(`${a.part.name}と${b.part.name}が重なっています`)
  return barrels || overlap
}

export function canPlaceHLGPart(...args: Parameters<typeof placementIssue>): boolean {
  return placementIssue(...args) === undefined
}

export function placementIssue(hull: HullCatalogEntry, design: HLGDesign, part: HLGPartDefinition, cell: HLGCell, rotation: HLGRotation, weaponSlot?: number, mountHeight = 0, barrels = slotBarrels(design, part, weaponSlot), factoryGallery = false): string | undefined {
  if (part.category === 'aux') return '補助兵装は専用スロットに装備してください'
  const component = { ...makeComponent(part, cell, rotation, weaponSlot), mountHeight, barrels, factoryGallery }
  return layoutIssue(hull, { ...design, components: [...design.components, component] })
}

// Validate the finished layout once, including the armor weight of its new VP span.
export function layoutIssue(hull: HullCatalogEntry, design: HLGDesign, overweight = '重量が上限を超えます') {
  const issue = validateHLGDesign(hull, design)[0]
  if (issue) return issue
  if (calculateWeight(hull, design) > designHullSize(hull.templateId).maxWeight) return overweight
}

/** Reuse the fixed loadout and its clearances while testing one part at many positions. */
export function preparePlacement(
  hull: HullCatalogEntry, design: HLGDesign, part: HLGPartDefinition,
  weaponSlot?: number, mountHeight = 0, barrels = slotBarrels(design, part, weaponSlot), factoryGallery = false,
  mirror?: (rotation: HLGRotation) => HLGRotation,
): (cell: HLGCell, rotation: HLGRotation) => boolean {
  if (part.category === 'aux') return () => false
  // The full validator resolves saved and custom definitions by ID.
  if (HLG_PART_BY_ID[part.partId] !== part) {
    return (cell, rotation) => {
      if (!canPlaceHLGPart(hull, design, part, cell, rotation, weaponSlot, mountHeight, barrels, factoryGallery)) return false
      const center = hlgGridSpec(hull).centerC
      if (!mirror || cell.c === center) return true
      const first = { ...makeComponent(part, cell, rotation, weaponSlot), mountHeight, barrels, factoryGallery }
      return canPlaceHLGPart(hull, { ...design, components: [...design.components, first] }, part,
        { c: center * 2 - cell.c, r: cell.r }, mirror(rotation), weaponSlot, mountHeight, barrels)
    }
  }
  const moving = { ...makeComponent(part, { c: 0, r: 0 }, 0, weaponSlot), mountHeight, barrels, factoryGallery }
  const trial = { ...design, components: [...design.components, moving] }
  const { checked, warnings } = inspectDesign(hull, trial, moving)
  if (warnings.length) return () => false
  const spec = hlgGridSpec(hull)
  const launchers = checked.filter(item => depthMount(item.part) && item.clearance.body)
  const limit = designHullSize(hull.templateId).maxWeight
  // Only a vital part's longitudinal span can change the armour weight.
  const fixedWeight = isVitalPart(part) ? undefined : calculateWeight(hull, trial)
  if (fixedWeight !== undefined && fixedWeight > limit) return () => false
  const weights = new Map<string, number>()
  const mate = mirror ? { ...moving, factoryGallery: false } : null
  const mateWeight = mate ? mountedWeight(part, barrels) : 0
  function trialWeight(candidate: Placement) {
    if (fixedWeight !== undefined) return fixedWeight
    const key = candidate.component.cell.r + '/' + candidate.rect.h
    const cached = weights.get(key)
    if (cached !== undefined) return cached
    const weight = calculateWeight(hull, trial)
    weights.set(key, weight)
    return weight
  }
  function clear(candidate: Placement) {
    warnings.length = 0
    checkMount(hull, spec, candidate, checked, warnings)
    if (warnings.length) return false
    // An existing rack must also retain its previously clear launch path.
    for (const launcher of launchers) {
      if (obstructsLaunch(launcher.clearance.body!, launcher.component.rotation, candidate.clearance, spec)) return false
    }
    for (const other of checked) if (interferes(other, candidate)) return false
    return true
  }
  return (cell, rotation) => {
    moving.cell = cell
    moving.rotation = part.fixedRotation ?? rotation
    if (!isPlacementInsideHull(hull, moving, part) || !isZoneAllowed(hull, moving, part)) return false
    const candidate = measurePlacement(hull, spec, moving, part)
    const weight = trialWeight(candidate)
    if (weight > limit || !clear(candidate)) return false
    if (!mate || !mirror || cell.c === spec.centerC) return true
    if (part.category === 'bridge') return false
    // A mirrored mount shares the same longitudinal armour span.
    if (weight + mateWeight > limit) return false
    mate.cell = { c: spec.centerC * 2 - cell.c, r: cell.r }
    mate.rotation = part.fixedRotation ?? mirror(rotation)
    const opposite = measurePlacement(hull, spec, mate, part)
    if (!clear(opposite) || interferes(candidate, opposite)) return false
    if (depthMount(part)) {
      checkMount(hull, spec, candidate, [opposite], warnings)
      checkMount(hull, spec, opposite, [candidate], warnings)
    }
    return !warnings.length
  }
}

export function findNearestValidCell(hull: HullCatalogEntry, design: HLGDesign, part: HLGPartDefinition, preferred: HLGCell, rotation?: HLGRotation, weaponSlot = nextAvailableWeaponSlot(design.components), mountHeight = 0, barrels = slotBarrels(design, part, weaponSlot), factoryGallery = false, searchRadius = 24): HLGCell | null {
  const spec = hlgGridSpec(hull)
  if (part.category === 'aux') return null
  const clamped = { c: clamp(preferred.c, 0, spec.cols - 1), r: clamp(preferred.r, 0, spec.rows - 1) }
  const candidates: HLGCell[] = []
  // Saved machinery can be farther than the normal search radius from midships.
  const machinery = isMachinery(part.category) || part.category === 'bridge'
  const radius = machinery ? spec.rows : searchRadius
  for (let r = Math.max(0, clamped.r - radius); r <= Math.min(spec.rows - 1, clamped.r + radius); r++) {
    if (machinery && !hlgCellZones(hull, { c: spec.centerC, r }).some(zone =>
      (zone === 'mid' || zone === 'aft') && part.allowedZones.includes(zone))) continue
    for (let c = Math.max(0, clamped.c - searchRadius); c <= Math.min(spec.cols - 1, clamped.c + searchRadius); c++) {
      candidates.push({ c, r })
    }
  }
  const distance = (cell: HLGCell) => (cell.r - clamped.r) ** 2 + (cell.c - clamped.c) ** 2
  candidates.sort((a, b) => distance(a) - distance(b))
  const accepts = preparePlacement(hull, design, part, weaponSlot, mountHeight, barrels, factoryGallery)
  return candidates.find(cell => accepts(cell, rotation ?? placementRotation(spec, part, cell))) ?? null
}

export function isPlacementInsideHull(hull: HullCatalogEntry, component: HLGComponentInstance, part: HLGPartDefinition): boolean {
  const rect = componentRect(component, part)
  // Each transverse slice is a single interval centred on the keel.
  const left = Math.floor(rect.left), right = Math.ceil(rect.left + rect.w) - 1
  const center = hlgGridSpec(hull).centerC
  const c = center - left > right - center ? left : right
  for (let r = Math.floor(rect.top); r < Math.ceil(rect.top + rect.h); r++) {
    if (!hlgCellIsInsideHull(hull, { c, r }, !part.type)) return false
  }
  return true
}

export function isZoneAllowed(hull: HullCatalogEntry, component: HLGComponentInstance, part: HLGPartDefinition): boolean {
  const rect = componentRect(component, part)
  const hasLengthLimit = part.allowedZones.some(zone => zone === 'fore' || zone === 'mid' || zone === 'aft')
  // Longitudinal limits take priority. Otherwise zone membership depends
  // only on the column, and every column admits internal equipment.
  if (hasLengthLimit) {
    for (let r = Math.floor(rect.top); r < Math.ceil(rect.top + rect.h); r++) {
      const zone = hlgCellZones(hull, { c: 0, r })[0]!
      if (!part.allowedZones.includes(zone)) return false
    }
  } else if (!part.allowedZones.includes('internal')) {
    for (let c = Math.floor(rect.left); c < Math.ceil(rect.left + rect.w); c++) {
      const zone = hlgCellZones(hull, { c, r: 0 })[1]!
      if (!part.allowedZones.includes(zone)) return false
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
