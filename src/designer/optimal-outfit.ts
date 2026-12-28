import { usesStarterBatteries } from '../game/data/default-armament'
import { bridgeShape } from '../game/data/bridge-shape'
import { partRatings } from '../game/data/system-ratings'
import { optimizeSpeed, hasOperatingPower, plantParts } from './fast-machinery'
import { CONCENTRATED_LIMIT } from './hlg-armor'
import { fitsHullClass } from './hlg-parts'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { engineSeries } from '../game/data/propulsion'
import { exhaustSeries } from '../game/data/exhaust'
import { bridgeSeries, equipmentSeries } from '../game/data/equipment-series'
import { starterMine, weaponFamilies, weaponModels } from '../game/data/weapon-branches'
import {
  auxiliarySlots, calculateHLGStats, defaultHLGDesign, depthMount, equipAuxiliary, findNearestValidCell, HLG_PART_BY_ID, hlgGridSpec, placementRotation,
  type HLGDesign, type HLGPartDefinition,
} from './hlg-system'
import { inDesignArea } from './design-area'
import { arrangeMachinery } from './arrange-machinery'
import { arrangeOutfit, needsBowRefit } from './arrange-outfit'
import { quickOutfit } from './quick-outfit'
import { isTorpedoRack, mountedWeight, nextAvailableWeaponSlot } from './hlg-slots'
import { gunObstructions } from './gun-obstructions'
import { armamentProfile } from './armament-profile'
import { fillArmament } from './fill-armament'

// Legacy IDs (light, heavy, mkalpha, ...) are not sortable grade numbers.
const grades = new Map<string, number>()
for (const series of [...engineSeries, ...exhaustSeries]) {
  series.models.forEach((model, i) => grades.set(model.partId, i + 1))
}
for (const series of bridgeSeries) {
  equipmentSeries(series).forEach((model, i) => grades.set(model.id, i + 1))
}
for (const { groups } of Object.values(weaponFamilies)) {
  for (const group of groups) for (const branch of group.columns) {
    branch.ids.forEach((id, i) => grades.set(id, i + 1))
  }
}
const grade = (part: HLGPartDefinition) => grades.get(part.partId) ??
  (part.seriesId ? equipmentSeries(part.seriesId).findIndex(model => model.id === part.partId) + 1 : 0)
const newest = (a: HLGPartDefinition, b: HLGPartDefinition) => grade(b) - grade(a) || a.weight - b.weight

// Choose a complete power plant before adding optional mounts. A higher steam
// turbine can require another boiler, and the exhaust must cover the whole set.
function upgradeSystems(hull: HullCatalogEntry, base: HLGDesign, parts: HLGPartDefinition[]) {
  const generic = usesStarterBatteries(hull.templateId)
  const bridges = parts.filter(p => p.category === 'bridge' && (!generic || !bridgeShape(p.partId)?.rear))
    .sort((a, b) => (generic && (partRatings(b.partId).command ?? 0) - (partRatings(a.partId).command ?? 0)) || newest(a, b))
    // Keep the newest mark of each size, so a compact predecessor can still fit.
    .filter((part, i, all) => !part.seriesId || all.findIndex(p => p.seriesId === part.seriesId &&
      p.footprint.w === part.footprint.w && p.footprint.h === part.footprint.h) === i)
  const funnels = parts.filter(p => p.category === 'funnel').sort(newest)
  const { boilers, engines } = plantParts(parts)
  if (![...bridges, ...funnels, ...boilers, ...engines].some(p =>
    !base.components.some(c => c.partId === p.partId))) return base

  const retained = base.components.filter(c => ['weapon', 'armor', 'aux'].includes(c.category))
  const { totalWeight, maxWeight, auxPowerRequired } = calculateHLGStats(hull, { ...base, components: retained })
  const plants = engines.flatMap(engine => {
    if (engine.engineType !== 'turbine') return [{ engine, boilers: [], rank: grade(engine) }]
    return boilers.map(boiler => {
      const count = Math.max(1, Math.ceil(((engine.requires?.power ?? 0) + auxPowerRequired) / boiler.provides!.power!))
      return { engine, boilers: Array<HLGPartDefinition>(count).fill(boiler), rank: (grade(boiler) + grade(engine)) / 2 }
    })
  }).sort((a, b) => b.rank - a.rank || b.engine.provides!.power! - a.engine.provides!.power!)
  for (const plant of plants) {
    const machinery = [...plant.boilers, plant.engine]
    const exhaust = machinery.reduce((sum, p) => sum + (p.requires?.funnelCapacity ?? 0), 0)
    const vents = exhaust ? funnels.map(p => Array<HLGPartDefinition>(Math.ceil(exhaust / p.provides!.smokeExhaust!)).fill(p))
      .sort((a, b) => grade(b[0]!) - grade(a[0]!) || a.length * a[0]!.weight - b.length * b[0]!.weight) : [[]]
    for (const bridge of bridges) for (const stacks of vents) {
      const systems = [bridge, ...stacks, ...machinery]
      if (totalWeight + systems.reduce((sum, p) => sum + p.weight, 0) > maxWeight) continue
      const components = systems.map((p, i) => ({
        instanceId: 'system.' + i, partId: p.partId, category: p.category,
        cell: { c: 0, r: 0 }, rotation: p.fixedRotation ?? 0,
      }))
      const trial = arrangeOutfit(hull, { ...base, components: [...components, ...retained] })
      if (trial && calculateHLGStats(hull, trial).canDeploy) return trial
    }
  }
  return base
}

// Prototype plans keep the researched boiler and stack models selected above.
function improveSpeed(hull: HullCatalogEntry, base: HLGDesign, parts: HLGPartDefinition[]) {
  const installed = new Set(base.components.map(c => c.partId))
  const equipment = parts.filter(p => installed.has(p.partId))
  const { boilers: [boiler], engines: [turbine] } = plantParts(equipment)
  if (!boiler || turbine?.engineType !== 'turbine') return base
  const funnel = equipment.find(p => p.category === 'funnel')
  const spec = hlgGridSpec(hull)
  const preferred = { c: spec.centerC, r: spec.topR + Math.round(spec.lengthCells * .7) }
  // Reserve capacity for the weapon plan. A second shaft needs only the
  // additional boilers and exhaust that the existing machinery cannot supply.
  const before = calculateHLGStats(hull, base)
  const candidate = { ...base, components: [...base.components] }
  function install(part: HLGPartDefinition, count: number) {
    for (let i = 0; i < count; i++) {
      const cell = findNearestValidCell(hull, candidate, part, preferred)
      if (!cell) return false
      candidate.components.push({
        instanceId: 'engine.' + candidate.components.length, partId: part.partId,
        category: part.category, cell, rotation: part.fixedRotation ?? 0,
      })
    }
    return true
  }
  const required = before.powerRequired + turbine.requires!.power!
  const count = Math.max(0, Math.ceil((required - before.steamSupply - before.nuclearOutput) / boiler.provides!.power!))
  if (!install(boiler, count) || !install(turbine, 1)) return base
  const deficit = before.smokeRequired + count * (boiler.requires?.funnelCapacity ?? 0) - before.smokeProvided
  if (deficit > 0 && (!funnel || !install(funnel, Math.ceil(deficit / funnel.provides!.smokeExhaust!)))) return base
  const stats = calculateHLGStats(hull, candidate)
  return hasOperatingPower(stats) && stats.speed > before.speed ? candidate : base
}

function output(part: HLGPartDefinition) {
  return ((part.firepower ?? 0) + (part.antiAir ?? 0)) * (part.accuracy ?? 1) / (part.reload || 1)
}

// A higher mark in an unrelated branch is not an upgrade. Rank branches by
// their strongest researched output, then try the newest model in that branch.
function rankedWeapons(parts: HLGPartDefinition[]) {
  const branches = new Map<string, HLGPartDefinition[]>()
  for (const part of parts.filter(p => p.type && p.ammo).sort((a, b) => output(b) - output(a))) {
    const model = weaponModels.get(part.partId)
    const key = model ? [part.type, part.weaponFamily, model.group, model.name].join('/') : part.partId
    const group = branches.get(key)
    if (group) group.push(part)
    else branches.set(key, [part])
  }
  return [...branches.values()].flatMap(group => group.sort((a, b) => grade(b) - grade(a)))
}

// Keep each weapon group on a single model and retain its existing firing positions.
function upgradeGroups(hull: HullCatalogEntry, design: HLGDesign, weapons: HLGPartDefinition[], keepSystems: boolean) {
  const { priority } = armamentProfile(hull)
  const guns = priority[0] === 'gun'
    ? weapons.filter(p => p.type === 'gun').sort((a, b) => (b.firepower ?? 0) - (a.firepower ?? 0))
    : undefined
  const rank = (part: HLGPartDefinition) => {
    const index = priority.findIndex(role => role === part.type)
    return index < 0 || depthMount(part) || part.weaponFamily === '機雷兵装' ? priority.length : index
  }
  const slots = new Set(design.components.filter(c => c.weaponSlot != null)
    .sort((a, b) => rank(HLG_PART_BY_ID[a.partId]!) - rank(HLG_PART_BY_ID[b.partId]!)).map(c => c.weaponSlot))
  for (const slot of slots) {
    if (slot == null) continue
    const current = HLG_PART_BY_ID[design.components.find(c => c.weaponSlot === slot)!.partId]!
    // A fast-firing starter gun can beat a battleship gun on reload alone.
    // Compare salvo strength first and keep the hull's twin/triple mount.
    const heavy = current.type === 'gun' && guns
    const blocked = keepSystems ? gunObstructions(hull, design).size : 0
    let triedRearrangement = false
    const suitable = (d: HLGDesign) => !keepSystems || gunObstructions(hull, d).size <= blocked
    for (const part of heavy || weapons) {
      if ((!heavy || part.firepower === current.firepower) && output(part) <= output(current)) continue
      if (part.type !== current.type || isTorpedoRack(part) !== isTorpedoRack(current) ||
        depthMount(part) !== depthMount(current) || (part.firepower ?? 0) < (current.firepower ?? 0) ||
        (part.antiAir ?? 0) < (current.antiAir ?? 0)) continue
      const components = design.components.map(c => c.weaponSlot === slot
        ? { ...c, partId: part.partId, barrels: heavy ? Math.max(c.barrels ?? 1, part.barrels ?? 1) : part.barrels } : c)
      const next = { ...design, components }
      // A larger turret may only fit after shifting the battery as a group.
      const stats = calculateHLGStats(hull, next)
      if (hasOperatingPower(stats) && suitable(next)) {
        design = next
        break
      }
      if (!heavy || stats.totalWeight - stats.armorWeight > stats.maxWeight || (keepSystems && triedRearrangement)) continue
      triedRearrangement = true
      const fitted = arrangeOutfit(hull, next, keepSystems)
      if (fitted && hasOperatingPower(calculateHLGStats(hull, fitted)) && suitable(fitted)) {
        design = fitted
        break
      }
    }
  }
  return design
}

function fillAuxiliary(hull: HullCatalogEntry, design: HLGDesign, parts: HLGPartDefinition[], minimumOnly = false) {
  const family = (part: HLGPartDefinition) => part.seriesId ?? part.partId
  const installed = new Set(design.components.filter(c => c.category === 'aux').map(c => family(HLG_PART_BY_ID[c.partId]!)))
  for (const part of parts.filter(p => p.category === 'aux').sort(newest)) {
    if (minimumOnly && installed.size) break
    if (installed.has(family(part))) continue
    const slot = auxiliarySlots(design).indexOf(undefined)
    if (slot < 0) break
    const next = equipAuxiliary(hull, design, part, slot)
    if (next === design) continue
    const stats = calculateHLGStats(hull, next)
    if (!hasOperatingPower(stats)) continue
    installed.add(family(part))
    design = next
  }
  return design
}

function inventory(design: HLGDesign) {
  return design.components.filter(c => c.category === 'weapon').map(c => c.partId + '/' + (c.barrels ?? 1)).sort().join('|')
}

const plans = ['balanced', 'mine', 'gun', 'aa', 'torpedo'] as const
type Plan = typeof plans[number]
export type OutfitMode = Plan | 'basic'
type Outfit = { design: HLGDesign; mode: OutfitMode }

// A stock or empty hull can still receive a complete outfit. Once machinery
// has been fitted, use its actual deck and below-deck clearances for every plan.
function fittedSystems(hull: HullCatalogEntry, current: HLGDesign) {
  const systems = current.components.filter(c => inDesignArea(c.category, true))
  if (!systems.some(c => c.category === 'turbine')) return
  const stock = defaultHLGDesign(hull).components.filter(c => inDesignArea(c.category, true))
  if (systems.length === stock.length && systems.every(c => stock.some(s =>
    s.partId === c.partId && s.cell.c === c.cell.c && s.cell.r === c.cell.r && s.rotation === c.rotation))) return
  return systems
}

export function optimalOutfit(hull: HullCatalogEntry, current: HLGDesign, available: HLGPartDefinition[], turn = 0): Outfit | null {
  const profile = armamentProfile(hull)
  const base = defaultHLGDesign(hull, 'starter')
  const remaining = { ...profile.starterLimit }
  base.components = base.components.filter(c => {
    if (c.category !== 'weapon') return c.category !== 'aux'
    const role = profile.priority.find(role => role === HLG_PART_BY_ID[c.partId]?.type)
    if (!role) return false
    if (remaining[role] === undefined) return true
    return remaining[role]-- > 0
  })
  base.components.forEach((c, i) => { c.instanceId = 'optimal.' + c.category + '.' + i })
  base.armorPlan = current.armorPlan
  base.components.push(...current.components.filter(c => c.category === 'aux' || c.category === 'armor'))
  const parts = available.filter(p => fitsHullClass(p, hull))
  const fixed = fittedSystems(hull, current)
  if (fixed) {
    base.components = [...fixed, ...base.components.filter(c => !inDesignArea(c.category, true))]
  }
  if (!base.components.every(c => fixed?.includes(c) || (fixed && c.category === 'weapon') || parts.some(p => p.partId === c.partId))) return null

  const systems = fixed ? base : upgradeSystems(hull, base, parts)
  const generic = usesStarterBatteries(hull.templateId)
  const weapons = rankedWeapons(parts)
  const design = fixed ? fitStarter(hull, base, weapons)
    : improveSpeed(hull, systems, parts)
  if (!hasOperatingPower(calculateHLGStats(hull, design))) return null
  const equipped = fillAuxiliary(hull, design, parts, true)
  const upgraded = fixed ? equipped : upgradeGroups(hull, equipped, weapons, false)
  function finish(candidate: HLGDesign, mode: OutfitMode): Outfit {
    const design = finalize(candidate, mode)
    if (needsBowRefit(hull, design)) {
      const aligned = arrangeOutfit(hull, design, true)
      if (aligned && !needsBowRefit(hull, aligned) && hasOperatingPower(calculateHLGStats(hull, aligned)) &&
        gunObstructions(hull, aligned).size <= gunObstructions(hull, design).size) return { design: aligned, mode }
    }
    return { design, mode }
  }
  function finalize(candidate: HLGDesign, mode: OutfitMode) {
    if (fixed) {
      // Secure a working battery first. Never sacrifice mounts for a heavier model.
      const refit = upgradeGroups(hull, fillArmament(hull, candidate, mode), weapons, true)
      return fillAuxiliary(hull, refit, parts)
    }
    const fitted = fit(fillAuxiliary(hull, candidate, parts))
    const aligned = arrangeMachinery(hull, fitted, true)
    const layout = aligned && hasOperatingPower(calculateHLGStats(hull, aligned)) ? aligned : fitted
    return fillArmament(hull, layout, mode)
  }
  function fit(equipped: HLGDesign) {
    // Prototype plans retain their researched engine set unless exhaust needs consolidation.
    if (!generic && equipped.components.filter(c => c.category === 'funnel').length <= 2) return equipped
    const fast = optimizeSpeed(hull, equipped, parts, generic ? 'outfit' : 'vents')
    if (!fast || fast === equipped) return equipped
    const arranged = arrangeOutfit(hull, fast)
    if (!arranged) return fast
    const aligned = calculateHLGStats(hull, arranged)
    const current = calculateHLGStats(hull, fast)
    const losesProtection = current.vitalPartRatio < CONCENTRATED_LIMIT && aligned.vitalPartRatio >= CONCENTRATED_LIMIT
    return !losesProtection && aligned.speed >= current.speed ? arranged : fast
  }
  const previous = inventory(current)
  let fallback: Outfit | null = null
  for (let i = 0; i < plans.length; i++) {
    const plan = plans[(turn + i) % plans.length]!
    const candidate = completeOutfit(hull, upgraded, weapons, plan, !!fixed)
    if (!candidate) continue
    const result = finish(candidate, plan)
    if (!result.design.components.some(c => c.category === 'weapon')) continue
    if (inventory(result.design) !== previous) return result
    fallback ??= result
  }
  if (fallback) return fallback
  if (fixed) return null
  const next = arrangeOutfit(hull, design) ?? arrangeOutfit(hull, systems)
  return next && finish(next, 'basic')
}

function fitStarter(hull: HullCatalogEntry, base: HLGDesign, weapons: HLGPartDefinition[]) {
  const mounts = base.components.filter(c => c.category === 'weapon')
  if (mounts.every(c => weapons.includes(HLG_PART_BY_ID[c.partId]!))) {
    const arranged = arrangeOutfit(hull, base, true)
    if (arranged) return arranged
    if (hasOperatingPower(calculateHLGStats(hull, base))) return base
  }
  // A whole starter set may overlap a fitted plant or exceed its remaining weight.
  let design = { ...base, components: base.components.filter(c => c.category !== 'weapon') }
  for (const role of armamentProfile(hull).priority) {
    for (const mount of mounts) {
      const part = HLG_PART_BY_ID[mount.partId]!
      if (part.type !== role || depthMount(part)) continue
      const next = addLightMount(hull, design, weapons, role)
      if (!next) break
      design = next
    }
  }
  return design
}

// Commit a group only when every mount fits. A single free slot can serve both sides.
function fitBattery(hull: HullCatalogEntry, design: HLGDesign, part: HLGPartDefinition,
  slot: number, row: number, count = 1, barrels = part.barrels) {
  const spec = hlgGridSpec(hull)
  const preferred = { c: spec.centerC, r: row }
  const components = [...design.components]
  const trial = { ...design, components }
  let opposite = slot
  for (let i = 0; i < count; i++) {
    if (i === 1) opposite = nextAvailableWeaponSlot(components) ?? slot
    const weaponSlot = i % 2 ? opposite : slot
    const cell = findNearestValidCell(hull, trial, part, preferred, undefined, weaponSlot, 0, barrels)
    if (!cell) return
    components.push({ instanceId: 'battery.' + components.length, partId: part.partId, category: part.category,
      cell, rotation: placementRotation(spec, part, cell), weaponSlot, barrels })
  }
  if (hasOperatingPower(calculateHLGStats(hull, trial))) return trial
}

function addLightMount(hull: HullCatalogEntry, design: HLGDesign, weapons: HLGPartDefinition[], role: string) {
  const spec = hlgGridSpec(hull)
  const stats = calculateHLGStats(hull, design)
  const choices = weapons.filter(p => p.type === role && (role !== 'torpedo' || isTorpedoRack(p)))
    .sort((a, b) => mountedWeight(a, 1) - mountedWeight(b, 1))
  for (const part of choices) {
    const barrels = role === 'aa' ? part.barrels : 1
    if (stats.totalWeight + mountedWeight(part, barrels) > stats.maxWeight) continue
    const same = design.components.find(c => c.partId === part.partId && c.barrels === barrels)
    const slot = same?.weaponSlot ?? nextAvailableWeaponSlot(design.components)
    if (slot == null) continue
    for (const fraction of [.25, .75, .5]) {
      const row = spec.topR + Math.round(fraction * spec.lengthCells)
      const trial = fitBattery(hull, design, part, slot, row, 1, barrels)
      if (trial) return trial
    }
  }
}

function completeOutfit(hull: HullCatalogEntry, design: HLGDesign, weapons: HLGPartDefinition[], plan: Plan, keepSystems: boolean) {
  const spec = hlgGridSpec(hull)
  const profile = armamentProfile(hull)
  const primary = profile.priority[0]!
  const candidates = [design]
  function addPair(role: 'gun' | 'torpedo' | 'aa') {
    for (let i = 0; i < 2; i++) {
      const result = quickOutfit(hull, design, role, false, weapons)
      const next = 'design' in result ? result.design : keepSystems && addLightMount(hull, design, weapons, role)
      if (!next) break
      design = next
      candidates.push(design)
    }
  }
  // Spend the first available weight and deck space on the class specialty.
  const first = plan === 'balanced' ? primary : plan === 'mine' ? 'aa' : plan
  addPair(first)
  // Only researched models may fill the optional batteries absent from a new hull.
  for (const type of ['mine', 'secondary', 'missile'] as const) {
    if (type === 'mine' && plan !== 'mine') continue
    if (type === 'secondary' && (!profile.secondary || plan === 'aa')) continue
    if (type === 'missile' && (plan === 'gun' || plan === 'torpedo')) continue
    const options = weapons.filter(p => type === 'mine' ? p.weaponFamily === '機雷兵装' : p.type === type)
    if (keepSystems) options.sort((a, b) => a.weight - b.weight)
    const count = type === 'secondary' ? profile.secondary : 1
    const slot = nextAvailableWeaponSlot(design.components)
    if (slot == null) continue
    for (const part of options) {
      if (part.partId === starterMine) {
        const result = quickOutfit(hull, design, 'mine', true, weapons)
        if (!('design' in result)) continue
        design = result.design
      } else {
        const trial = fitBattery(hull, design, part, slot, spec.topR + 25, count)
        if (!trial) continue
        design = trial
      }
      candidates.push(design)
      break
    }
  }
  // Add mounts in pairs so the focused plans still allow a symmetric layout.
  const support = primary === plan ? profile.priority[1] ?? primary : primary
  const rest = plan === 'balanced' ? profile.support
    : plan === 'mine' ? [primary] : [support, first]
  for (const role of rest) addPair(role)
  // Retry with fewer optional additions instead of returning an asymmetric layout.
  for (const candidate of candidates.reverse()) {
    const arranged = arrangeOutfit(hull, candidate, keepSystems)
    if (arranged && hasOperatingPower(calculateHLGStats(hull, arranged))) return arranged
    if (keepSystems && hasOperatingPower(calculateHLGStats(hull, candidate))) return candidate
  }
  return null
}
