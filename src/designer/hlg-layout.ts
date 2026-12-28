import { clearFactoryLanes } from './factory-lanes'
import { allowsSmallFunnel } from '../game/data/exhaust'
import { funnelShape } from '../game/data/funnel-shape'
import { factorySection } from '../game/data/yamato-aa'
import { LIGHT_CRUISER_ID, PROTOTYPE_HULLS, prototypeForHull } from '../game/data/default-armament'
import { isMachinery, isSharedDeckPart } from './design-area'
import { starterSensors } from '../game/data/equipment-series'
import { normalizedMountHeight } from '../game/data/gun-mount-geometry'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import type { WeaponTemplate } from '../game/data/masterdata'
import { starterLoadout, getDefaultLoadout, retiredGunId, currentGunPart, currentWeaponId, starterGun } from '../game/data/weapon-catalog'
import type { HLGDesign, HLGGridSpec, HLGCell } from './hlg-types'
import { hlgGridSpec, clamp, componentRect, depthMount, placementRotation } from './hlg-grid'
import { HLG_PART_BY_ID, FOOTPRINT_SCALE } from './hlg-parts'
import { normalizeArmorPlan } from './hlg-armor'
import { bodiesInterfere, gunClearance, type GunClearance } from './gun-clearance'
import { makeComponent, nextAvailableWeaponSlot, mainGunCount, normalizeWeaponSlots } from './hlg-slots'
import { findNearestValidCell, auxiliarySlots, isZoneAllowed, isPlacementInsideHull, rectsOverlap, validateHLGDesign } from './hlg-placement'

const HLG_GRID_VERSION = 5

function mountCell(spec: HLGGridSpec, y: number, x = 0): HLGCell {
  return {
    c: Math.round(spec.centerC + x * spec.beamCells / 2),
    r: Math.round(spec.topR - .5 + (y + 1) * (spec.lengthCells - 1) / 2),
  }
}

export function defaultHLGDesign(hull: HullCatalogEntry, preset: 'factory' | 'starter' = 'factory'): HLGDesign {
  const spec = hlgGridSpec(hull)
  const parts = defaultPartsForHull(hull, preset === 'factory' ? prototypeForHull(hull.shipType, hull.templateId) : undefined)
  const design = blankDesign(hull)
  const { components } = design
  for (const item of parts) {
    const part = HLG_PART_BY_ID[item.partId]
    if (!part) continue
    const preferred = mountCell(spec, item.y)
    const rotation = part.fixedRotation ?? 0
    const factoryGallery = preset === 'factory' && hull.templateId === PROTOTYPE_HULLS.battleship && !!factorySection(part.partId)
    const cell = findNearestValidCell(hull, design, part, preferred, rotation, undefined, 0, undefined, factoryGallery)
    if (!cell) continue
    const component = makeComponent(part, cell, rotation, nextAvailableWeaponSlot(components))
    if (factoryGallery) component.factoryGallery = true
    components.push(component)
  }
  addStandardWeapons(hull, spec, design, preset === 'starter' ? starterLoadout(hull.shipType) : getDefaultLoadout(hull.shipType, hull.templateId))
  starterSensors.forEach((id, auxSlot) => {
    components.push({ ...makeComponent(HLG_PART_BY_ID[id]!, { c: 0, r: 0 }, 0), auxSlot })
  })
  // Factory IDs must also be reproducible when a mission starts without a saved design.
  components.forEach((part, i) => { part.instanceId = 'factory.' + i })
  if (preset === 'factory' && hull.national) clearFactoryLanes(hull, design)
  return design
}

export function cloneHLGDesign(design: HLGDesign): HLGDesign {
  return {
    ...design,
    armorPlan: { ...design.armorPlan },
    components: design.components.map(component => ({ ...component, cell: { ...component.cell } })),
  }
}

export function normalizeHLGDesign(hull: HullCatalogEntry, design: HLGDesign): HLGDesign {
  const cloned = cloneHLGDesign(design)
  const galleries = new Set<string>()
  for (const component of cloned.components) {
    // Older saves identified the factory fittings by part ID alone.
    if (hull.templateId === PROTOTYPE_HULLS.battleship && (cloned.gridVersion < 5 || component.factoryGallery)
      && factorySection(component.partId) && !galleries.has(component.partId)) {
      component.factoryGallery = true
      galleries.add(component.partId)
    } else delete component.factoryGallery
    if (component.partId === 'part.weapon.' + retiredGunId) component.barrels = starterGun.barrels
    component.partId = currentGunPart(component.partId)
    const part = HLG_PART_BY_ID[component.partId]
    if (part?.type === 'gun') component.barrels = mainGunCount(part, component.barrels)
    if (component.mountHeight !== undefined) component.mountHeight = normalizedMountHeight(component.mountHeight)
  }
  cloned.armorPlan = normalizeArmorPlan(cloned.armorPlan)
  if (cloned.gridVersion < 4) {
    const spec = hlgGridSpec(hull)
    const scale = cloned.gridVersion < 2 ? FOOTPRINT_SCALE : 1
    for (const component of cloned.components) {
      if (component.category !== 'aux') component.cell = migrateGridCell(spec, component.cell, scale)
    }
  }
  cloned.gridVersion = HLG_GRID_VERSION
  return migrateSmallFunnels(hull, restoreLayout(hull, cloned))
}

// Keep the original equipment if a complete refit would displace other mounts.
function migrateSmallFunnels(hull: HullCatalogEntry, restored: HLGDesign) {
  if (allowsSmallFunnel(hull)) return restored
  const old = restored.components.filter(c => c.category === 'funnel')
  if (!old.length || old.some(c => funnelShape(c.partId)?.size !== 'small')) return restored
  const upgraded = { ...restored, components: restored.components.filter(c => c.category !== 'funnel') }
  const large = HLG_PART_BY_ID['part.funnel.large']!
  const smoke = upgraded.components.reduce((sum, c) => sum + (HLG_PART_BY_ID[c.partId]?.requires?.funnelCapacity ?? 0), 0)
  const count = Math.max(1, Math.ceil(smoke / large.provides!.smokeExhaust!))
  for (let i = 0; i < count; i++) {
    const previous = old[i]
    if (!previous) return restored
    const cell = findNearestValidCell(hull, upgraded, large, previous.cell)
    if (!cell) return restored
    upgraded.components.push({ ...previous, partId: large.partId, cell, rotation: 0 })
  }
  return upgraded
}

// Before v4 the grid had two cells of padding on all sides.
function migrateGridCell(spec: HLGGridSpec, cell: HLGCell, scale = 1): HLGCell {
  const previousCenter = Math.max(4, Math.floor(Math.ceil(spec.beamCells) / 2) + 2)
  return {
    c: clamp(Math.round(cell.c * scale) + spec.centerC - previousCenter, 0, spec.cols - 1),
    r: clamp(Math.round(cell.r * scale) + spec.topR - 2, 0, spec.rows - 1),
  }
}

// The old stock AA decks overlapped. Moving the stack alone would hit the
// aft 15.5 cm gun. Only move this exact factory group, and only as a unit.
function separateStockGalleries(hull: HullCatalogEntry, design: HLGDesign, center: number) {
  if (hull.templateId !== PROTOTYPE_HULLS.battleship) return
  const rows = [106, 126, 148] as const
  const at = (partId: string, r: number) => design.components.find(c =>
    c.partId === partId && c.cell.c === center && c.cell.r === r)
  const funnel = at('part.funnel.large', rows[1])
  const gun = at('part.weapon.weapon.gun.155mm.l60', rows[2])
  if (!funnel?.factoryGallery || !gun || !at('part.bridge.bb', rows[0])?.factoryGallery) return
  funnel.cell.r += 6
  gun.cell.r += 4
  if (validateHLGDesign(hull, design).length) {
    funnel.cell.r = rows[1]
    gun.cell.r = rows[2]
  }
}

// Keep the component format for old saves. Auxiliary equipment occupies no cell.
function restoreLayout(hull: HullCatalogEntry, design: HLGDesign): HLGDesign {
  const spec = hlgGridSpec(hull)
  separateStockGalleries(hull, design, spec.centerC)
  auxiliarySlots(design).forEach((item, slot) => {
    if (item) item.auxSlot = slot
  })
  const components = normalizeWeaponSlots(design.components)
  const weapons = components.filter(c => c.category === 'weapon')
  const deckStructures: { rect: ReturnType<typeof componentRect>; clearance: GunClearance }[] = []
  const shifted = components.filter(c => {
    const part = HLG_PART_BY_ID[c.partId]
    if (part && depthMount(part)) c.rotation = placementRotation(spec, part, c.cell)
    if (part?.fixedRotation != null && c.rotation !== part.fixedRotation) {
      // A corrected footprint may overlap its neighbours. Recheck it before restoring.
      c.rotation = part.fixedRotation
      return true
    }
    if (!part || (!isMachinery(part.category) && part.category !== 'bridge')) return false
    if (!isZoneAllowed(hull, c, part) || !isPlacementInsideHull(hull, c, part)) return true
    // Saved cells predate grade-specific deck fittings. Respect gun positions
    // without moving structures for unrelated weapon warnings.
    if (isSharedDeckPart(part.category) && weapons.length &&
      validateHLGDesign(hull, { ...design, components: [...weapons, c] }).length &&
      !validateHLGDesign(hull, { ...design, components: weapons }).length) return true
    // Preserve the first fitting structure if an old save stacks a bridge and funnel.
    if (isSharedDeckPart(part.category)) {
      const rect = componentRect(c, part)
      const clearance = gunClearance(c, part, hull, spec)
      if (deckStructures.some(other => rectsOverlap(rect, other.rect) || bodiesInterfere(clearance, other.clearance))) return true
      deckStructures.push({ rect, clearance })
    }
    return false
  })
  if (!shifted.length) return { ...design, components }
  const fixed = components.filter(c => !shifted.includes(c))
  for (const component of shifted) {
    const part = HLG_PART_BY_ID[component.partId]!
    const layout = { ...design, components: fixed }
    const findCell = (rotation: typeof component.rotation) =>
      findNearestValidCell(hull, layout, part, component.cell, rotation, undefined, 0, undefined, component.factoryGallery)
    let cell = findCell(component.rotation)
    // A wider refit can exceed the beam at every row in the saved orientation.
    if (!cell && part.category === 'bridge' && part.fixedRotation == null && part.footprint.w !== part.footprint.h) {
      const turned = ({ 0: 90, 90: 0, 180: 270, 270: 180 } as const)[component.rotation]
      cell = findCell(turned)
      if (cell) component.rotation = turned
    }
    // Keep an unplaceable part and its warning for manual repair instead of losing it.
    if (cell) {
      component.cell = cell
      fixed.push(component)
    }
  }
  return { ...design, components }
}

function addStandardWeapons(hull: HullCatalogEntry, spec: HLGGridSpec, design: HLGDesign, weapons: WeaponTemplate[]): void {
  const { components } = design
  // Reserve space for large launchers before fitting the smaller AA batteries.
  const start = components.length
  const slots = [...weapons.entries()]
  slots.sort(([, a], [, b]) => Number(a.type === 'aa') - Number(b.type === 'aa'))
  for (const [slot, weapon] of slots) {
    const part = HLG_PART_BY_ID[`part.weapon.${weapon.id}`]
    if (!part) throw new Error(`Unknown standard weapon: ${weapon.id}`)
    for (const entry of weapon.mounts ?? []) {
      const mount = entry.mount
      if (!mount) throw new Error(`Missing standard mount: ${weapon.id}`)
      const preferred = mountCell(spec, mount.y, mount.x)
      const facing = entry.rotation
      const cell = findNearestValidCell(hull, design, part, preferred, facing, slot, entry.mountHeight, entry.barrels)
        // Flight decks can displace an entire battery beyond the local placement radius.
        ?? findNearestValidCell(hull, design, part, preferred, facing, slot, entry.mountHeight, entry.barrels, false, Math.max(spec.cols, spec.rows))
      if (!cell) throw new Error(`Standard armament does not fit ${hull.templateId}: ${part.name}`)
      components.push({ ...makeComponent(part, cell, facing ?? placementRotation(spec, part, cell), slot), barrels: entry.barrels, mountHeight: entry.mountHeight })
    }
  }
  components.push(...components.splice(start).sort((a, b) => a.weaponSlot! - b.weaponSlot!))
}

export function migrateLegacyDesignerState(hull: HullCatalogEntry, legacy: unknown): HLGDesign {
  const design = defaultHLGDesign(hull)
  if (!legacy || typeof legacy !== 'object') return design
  const spec = hlgGridSpec(hull)
  const record = legacy as { design?: Record<string, string | { weaponId?: string; barrels?: number }>; layout?: { slotCells?: Record<string, HLGCell> } }
  for (const [index, slot] of hull.slots.entries()) {
    const entry = record.design?.[slot.id]
    const weaponId = typeof entry === 'string' ? entry : entry?.weaponId
    if (!weaponId) continue
    const part = HLG_PART_BY_ID['part.weapon.' + currentWeaponId(weaponId)]
    if (!part) continue
    const saved = record.layout?.slotCells?.[slot.id]
    const preferred = saved ? migrateGridCell(spec, saved) : legacySlotToCell(spec, slot.x, slot.y)
    // An explicit legacy choice replaces its slot, even when all preset slots are full.
    const remaining = design.components.filter(component => component.weaponSlot !== index)
    const barrels = weaponId !== retiredGunId && typeof entry === 'object' ? entry.barrels ?? part.barrels : part.barrels
    const cell = findNearestValidCell(hull, { ...design, components: remaining }, part, preferred, undefined, index, 0, barrels)
    if (!cell) continue
    design.components = [...remaining, { ...makeComponent(part, cell, placementRotation(spec, part, cell), index), barrels }]
  }
  return design
}

function lightMachinery(boiler: number, turbine: number) {
  return [
    { partId: 'part.boiler.light', y: boiler },
    { partId: 'part.turbine.light', y: turbine },
  ]
}

function defaultPartsForHull(hull: HullCatalogEntry, templateId?: string): Array<{ partId: string; y: number }> {
  const shipClass = hull.shipType
  if (templateId === PROTOTYPE_HULLS.destroyer) return [
    { partId: 'part.bridge.dd', y: -.165 },
    { partId: 'part.funnel.small', y: -.03 },
    ...lightMachinery(-.03, .12),
  ]
  if (templateId === LIGHT_CRUISER_ID) return [
    { partId: 'part.bridge.ca', y: -.125 },
    { partId: 'part.funnel.small.6', y: .065 },
    ...lightMachinery(.065, .205),
  ]
  if (templateId === PROTOTYPE_HULLS.cruiser) return [
    { partId: 'part.bridge.ca', y: -.155 },
    { partId: 'part.funnel.large', y: .055 },
    ...lightMachinery(.055, .23),
  ]
  if (templateId === PROTOTYPE_HULLS.battleship) return [
    { partId: 'part.bridge.bb', y: -.08 },
    { partId: 'part.funnel.large', y: .19 },
    ...lightMachinery(.115, .23),
  ]
  return [
    { partId: 'part.bridge.dd', y: shipClass === 'battleship' ? -.035 : -.12 },
    { partId: allowsSmallFunnel(hull) ? 'part.funnel.small' : 'part.funnel.large', y: shipClass === 'destroyer' ? -.05 : shipClass === 'battleship' ? .235 : .15 },
    ...lightMachinery(.13, .30),
  ]
}

export function blankDesign(hull: HullCatalogEntry): HLGDesign {
  return {
    hullTemplateId: hull.templateId,
    shipClass: hull.shipType,
    gridVersion: HLG_GRID_VERSION,
    armorPlan: { belt: 0, deck: 0, bulkhead: 0 },
    components: [],
  }
}

function legacySlotToCell(spec: HLGGridSpec, x: number, y: number): HLGCell {
  return {
    c: Math.round(spec.centerC + x * (spec.beamCells / 2) * 0.92),
    r: Math.round(spec.topR + ((y + 1) / 2) * (spec.lengthCells - 1)),
  }
}
