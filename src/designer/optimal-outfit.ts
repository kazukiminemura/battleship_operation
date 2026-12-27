import { usesStarterBatteries } from '../game/data/default-armament'
import { bridgeShape } from '../game/data/bridge-shape'
import { partRatings } from '../game/data/system-ratings'
import { fastMachinery, hasOperatingPower } from './fast-machinery'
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
import { arrangeOutfit } from './arrange-outfit'
import { quickOutfit } from './quick-outfit'

const priorities = {
  destroyer: ['torpedo', 'aa', 'gun'],
  cruiser: ['aa', 'gun', 'torpedo'],
  battleship: ['gun', 'aa', 'torpedo'],
} as const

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
  const boilers = parts.filter(p => p.engineType === 'boiler')
  const engines = parts.filter(p => p.category === 'turbine')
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
  const installed = (category: 'boiler' | 'turbine' | 'funnel') => {
    const id = base.components.find(c => c.category === category)?.partId
    return parts.find(p => p.partId === id)
  }
  const boiler = installed('boiler')
  const turbine = installed('turbine')
  if (!boiler || turbine?.engineType !== 'turbine') return base
  const funnel = installed('funnel')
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
  const count = Math.max(0, Math.ceil((required - before.steamSupply) / boiler.provides!.power!))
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
function upgradeGroups(hull: HullCatalogEntry, design: HLGDesign, weapons: HLGPartDefinition[]) {
  const guns = usesStarterBatteries(hull.templateId) && hull.shipType !== 'destroyer'
    ? weapons.filter(p => p.type === 'gun').sort((a, b) => (b.firepower ?? 0) - (a.firepower ?? 0))
    : undefined
  const slots = new Set(design.components.map(c => c.weaponSlot))
  for (const slot of slots) {
    if (slot == null) continue
    const current = HLG_PART_BY_ID[design.components.find(c => c.weaponSlot === slot)!.partId]!
    // A fast-firing starter gun can beat a battleship gun on reload alone.
    // Compare salvo strength first and keep the hull's twin/triple mount.
    const heavy = current.type === 'gun' && guns
    for (const part of heavy || weapons) {
      if ((!heavy || part.firepower === current.firepower) && output(part) <= output(current)) continue
      if (part.type !== current.type || depthMount(part) !== depthMount(current) || (part.firepower ?? 0) < (current.firepower ?? 0) ||
        (part.antiAir ?? 0) < (current.antiAir ?? 0)) continue
      const components = design.components.map(c => c.weaponSlot === slot
        ? { ...c, partId: part.partId, barrels: heavy ? Math.max(c.barrels ?? 1, part.barrels ?? 1) : part.barrels } : c)
      const next = { ...design, components }
      // A larger turret may only fit after shifting the battery as a group.
      const stats = calculateHLGStats(hull, next)
      if (stats.canDeploy) {
        design = next
        break
      }
      if (!heavy || stats.totalWeight - stats.armorWeight > stats.maxWeight) continue
      const fitted = arrangeOutfit(hull, next)
      if (fitted && calculateHLGStats(hull, fitted).canDeploy) {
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
  return design.components.filter(c => c.category === 'weapon').map(c => c.partId).sort().join('|')
}

const plans = ['balanced', 'mine', 'gun', 'aa', 'torpedo'] as const
type Plan = typeof plans[number]
export type OutfitMode = Plan | 'basic'
type Outfit = { design: HLGDesign; mode: OutfitMode }

export function optimalOutfit(hull: HullCatalogEntry, current: HLGDesign, available: HLGPartDefinition[], turn = 0): Outfit | null {
  const base = defaultHLGDesign(hull, 'starter')
  base.components = base.components.filter(c => c.category !== 'aux')
  base.components.forEach((c, i) => { c.instanceId = 'optimal.' + i })
  base.armorPlan = current.armorPlan
  base.components.push(...current.components.filter(c => c.category === 'aux' || c.category === 'armor'))
  const parts = available.filter(p => fitsHullClass(p, hull))
  if (!base.components.every(c => parts.some(p => p.partId === c.partId))) return null

  const systems = upgradeSystems(hull, base, parts)
  const generic = usesStarterBatteries(hull.templateId)
  const design = improveSpeed(hull, systems, parts)
  if (!hasOperatingPower(calculateHLGStats(hull, design))) return null
  const weapons = rankedWeapons(parts)
  const upgraded = upgradeGroups(hull, fillAuxiliary(hull, design, parts, true), weapons)
  function finish(candidate: HLGDesign, mode: OutfitMode): Outfit {
    const equipped = fillAuxiliary(hull, candidate, parts)
    // Prototype plans retain their researched engine set, but use the same
    // exhaust selection as the speed planner.
    if (!generic && equipped.components.filter(c => c.category === 'funnel').length <= 2) return { design: equipped, mode }
    const fast = fastMachinery(hull, equipped, parts, !generic)
    if (!fast || fast === equipped) return { design: equipped, mode }
    const arranged = arrangeOutfit(hull, fast)
    if (arranged) {
      const aligned = calculateHLGStats(hull, arranged)
      const current = calculateHLGStats(hull, fast)
      // Do not trade concentrated protection for a centerline-only rearrangement.
      const losesProtection = current.vitalPartRatio < CONCENTRATED_LIMIT && aligned.vitalPartRatio >= CONCENTRATED_LIMIT
      if (!losesProtection && aligned.speed >= current.speed) return { design: arranged, mode }
    }
    return { design: fast, mode }
  }
  const previous = inventory(current)
  let fallback: Outfit | null = null
  for (let i = 0; i < plans.length; i++) {
    const plan = plans[(turn + i) % plans.length]!
    const candidate = completeOutfit(hull, upgraded, weapons, plan)
    if (!candidate) continue
    if (inventory(candidate) !== previous) return finish(candidate, plan)
    fallback ??= { design: candidate, mode: plan }
  }
  const next = fallback?.design ?? arrangeOutfit(hull, design) ?? arrangeOutfit(hull, systems)
  return next && finish(next, fallback?.mode ?? 'basic')
}

function completeOutfit(hull: HullCatalogEntry, design: HLGDesign, weapons: HLGPartDefinition[], plan: Plan) {
  const spec = hlgGridSpec(hull)
  const candidates = [design]
  // Only researched models may fill the optional batteries absent from a new hull.
  for (const type of ['mine', 'secondary', 'missile'] as const) {
    if (type === 'mine' && plan !== 'mine') continue
    if (type === 'secondary' && (hull.shipType === 'destroyer' || plan === 'aa')) continue
    if (type === 'missile' && (plan === 'gun' || plan === 'torpedo')) continue
    const part = weapons.find(p => type === 'mine' ? p.weaponFamily === '機雷兵装' : p.type === type)
    if (!part) continue
    if (part.partId === starterMine) {
      const result = quickOutfit(hull, design, 'mine')
      if ('design' in result) {
        design = result.design
        candidates.push(design)
      }
      continue
    }
    const count = type !== 'secondary' ? 1 : hull.shipType === 'battleship' ? 4 : 2
    const slot = Math.max(...design.components.map(c => c.weaponSlot ?? -1)) + 1
    const components = [...design.components]
    for (let i = 0; i < count; i++) {
      const weaponSlot = slot + i % 2
      const cell = findNearestValidCell(hull, { ...design, components }, part,
        { c: spec.centerC, r: spec.topR + 25 }, undefined, weaponSlot)
      if (!cell) break
      components.push({ instanceId: 'optimal.' + type + i, partId: part.partId,
        category: 'weapon', cell, rotation: placementRotation(spec, part, cell), weaponSlot, barrels: part.barrels })
    }
    if (components.length === design.components.length + count && calculateHLGStats(hull, { ...design, components }).canDeploy) {
      design = { ...design, components }
      candidates.push(design)
    }
  }
  // Add mounts in pairs so the focused plans still allow a symmetric layout.
  const roles = priorities[hull.shipType]
  const support = roles[0] === plan ? roles[1] : roles[0]
  const additions: (typeof roles)[number][] = plan === 'balanced' ? [...roles, ...roles]
    : plan === 'mine' ? ['aa', 'aa', support, support]
    : [plan, plan, support, support, plan, plan]
  for (const role of additions) {
    const result = quickOutfit(hull, design, role, false)
    if ('design' in result) {
      design = result.design
      candidates.push(design)
    }
  }
  // Retry with fewer optional additions instead of returning an asymmetric layout.
  for (const candidate of candidates.reverse()) {
    const arranged = arrangeOutfit(hull, candidate)
    if (arranged) return arranged
  }
  return null
}
