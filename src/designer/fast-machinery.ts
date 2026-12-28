import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { designHullSize } from '../game/data/hull-size'
import { engineSeries, type EngineType } from '../game/data/propulsion'
import { fitsHullClass, HLG_PART_BY_ID } from './hlg-parts'
import { isMachinery } from './design-area'
import { hlgGridSpec, machineryRoom } from './hlg-grid'
import { arrangeMachinery } from './arrange-machinery'
import { findNearestValidCell } from './hlg-placement'
import { makeComponent, mountedWeight } from './hlg-slots'
import { armamentProfile } from './armament-profile'
import { calculateHLGStats, propulsionPlant, propulsionSpeed } from './hlg-stats'
import type { HLGDesign, HLGPartDefinition as Part, HLGStats } from './hlg-types'

// Deployment validation alone does not check power for auxiliary equipment.
export function hasOperatingPower(stats: HLGStats) {
  return stats.canDeploy && stats.powerProvided >= stats.powerRequired
    && Math.max(0, stats.steamSupply + stats.nuclearOutput - stats.auxPowerRequired) >= stats.turbinePowerRequired
}

// Reactor placements share the turbine category in saved designs, but supply steam.
export function plantParts(parts: Part[]) {
  return {
    boilers: parts.filter(p => p.engineType === 'boiler' || p.engineType === 'nuclear'),
    engines: parts.filter(p => p.engineType === 'turbine' || p.engineType === 'gas'),
  }
}

// Area and weight are upper bounds. The placement check handles obstructions and hull shape.
function area(part: Part) {
  return part.footprint.w * part.footprint.h
}

function* plants(parts: Part[], demand: number, budget: number, room: number) {
  const { boilers, engines } = plantParts(parts)
  for (const engine of engines) {
    const cells = area(engine)
    if (engine.engineType !== 'turbine') {
      for (let n = 1; n * engine.weight <= budget && n * cells <= room; n++) {
        if (n * engine.provides!.power! >= demand) yield Array<Part>(n).fill(engine)
      }
      continue
    }
    for (const boiler of boilers) {
      for (let n = 1; ; n++) {
        const required = demand + n * engine.requires!.power!
        const count = Math.ceil(required / boiler.provides!.power!)
        if (n * engine.weight + count * boiler.weight > budget || n * cells + count * area(boiler) > room) break
        yield [...Array<Part>(n).fill(engine), ...Array<Part>(count).fill(boiler)]
      }
    }
  }
}

function vents(funnels: Part[], smoke: number) {
  if (!smoke) return [[]]
  // Identical footprint and count have identical placement options.
  const choices = new Map<string, Part[]>()
  for (const funnel of funnels) {
    const count = Math.ceil(smoke / funnel.provides!.smokeExhaust!)
    const key = [count, funnel.footprint.w, funnel.footprint.h].join('/')
    const previous = choices.get(key)
    if (!previous || previous[0]!.weight > funnel.weight) choices.set(key, Array<Part>(count).fill(funnel))
  }
  return [...choices.values()]
}

// Research order comes from the catalogue, including the legacy light/heavy IDs.
function* preferredEngines(parts: Part[]) {
  const available = new Map(parts.map(p => [p.partId, p]))
  function latest(type: EngineType) {
    return engineSeries.find(s => s.key === type)!.models
      .map(m => available.get(m.partId)).filter((p): p is Part => !!p).reverse()
  }
  const turbines = latest('turbine')
  function* steamPlants(type: 'nuclear' | 'boiler') {
    for (const source of latest(type)) {
      for (const turbine of turbines) yield [source, turbine]
    }
  }
  yield* steamPlants('nuclear')
  for (const gas of latest('gas')) yield [gas]
  yield* steamPlants('boiler')
}

export function fastMachinery(hull: HullCatalogEntry, design: HLGDesign, parts: Part[]) {
  const support = parts.filter(p => p.category === 'bridge' || p.category === 'funnel')
  const installed = design.components.filter(c => c.category === 'boiler' || c.category === 'turbine')
  const stripped = { ...design, components: design.components.filter(c => !isMachinery(c.category)) }
  // Installed weapons already count toward the class battery allowance.
  const installedWeight = stripped.components.reduce((sum, c) => {
    const part = HLG_PART_BY_ID[c.partId]
    return c.category === 'weapon' && part ? sum + mountedWeight(part, c.barrels) : sum
  }, 0)
  const target = Math.round(designHullSize(hull.templateId).maxWeight * armamentProfile(hull).reserve)
  const reserve = Math.max(0, target - installedWeight)
  // Relax the allowance only if no available plant fits and the ship cannot operate.
  for (const allowance of reserve ? [reserve, 0] : [0]) {
    for (const engines of preferredEngines(parts)) {
      const same = installed.every(c => engines.some(p => p.partId === c.partId))
      const result = optimizeSpeed(hull, same ? design : stripped, [...support, ...engines], 'machinery', allowance)
      if (result) return result
    }
    if (hasOperatingPower(calculateHLGStats(hull, design))) return design
  }
}

export function optimizeSpeed(hull: HullCatalogEntry, design: HLGDesign, parts: Part[], mode: 'machinery' | 'outfit' | 'vents', reserve = 0) {
  const keepEngines = mode === 'vents'
  const original = calculateHLGStats(hull, design)
  const base = { ...design, components: design.components.filter(c => keepEngines ? c.category !== 'funnel' : !isMachinery(c.category)) }
  const spec = hlgGridSpec(hull)
  const center = { c: spec.centerC, r: spec.topR + Math.floor(spec.lengthCells / 2) }
  function install(trial: HLGDesign, part: Part) {
    const cell = findNearestValidCell(hull, trial, part, center)
    if (!cell) return false
    trial.components.push(makeComponent(part, cell, 0))
    return true
  }
  if (!base.components.some(c => c.category === 'bridge')) {
    const bridges = parts.filter(p => p.category === 'bridge').sort((a, b) => a.weight - b.weight)
    if (!bridges.some(p => install(base, p))) return
  }
  const stats = calculateHLGStats(hull, base)
  const limit = stats.maxWeight - reserve
  const funnels = parts.filter(p => p.category === 'funnel' && fitsHullClass(p, hull))
  const stacksBySmoke = new Map<number, Part[][]>()
  const candidates = []
  const retained = propulsionPlant(base.components.map(c => HLG_PART_BY_ID[c.partId]!).filter(Boolean))
  const cells = machineryRoom(hull)
  const engines = keepEngines ? [[]] : plants(parts, stats.auxPowerRequired, limit - stats.totalWeight, cells.length)
  for (const plant of engines) {
    const smoke = plant.reduce((sum, p) => sum + (p.requires?.funnelCapacity ?? 0), stats.smokeRequired)
    const power = propulsionPlant(plant, retained)
    const plantWeight = plant.reduce((sum, p) => sum + p.weight, stats.totalWeight)
    const options = stacksBySmoke.get(smoke) ?? vents(funnels, smoke)
    stacksBySmoke.set(smoke, options)
    for (const stacks of options) {
      if (mode === 'outfit' && stacks.length && stacks.length * stacks[0]!.footprint.h > spec.lengthCells * .38) continue
      const weight = stacks.reduce((sum, p) => sum + p.weight, plantWeight)
      if (weight > limit) continue
      // Installing machinery can only extend the armored span of the retained equipment.
      candidates.push({ systems: [...plant, ...stacks], stackCount: stacks.length, bound: propulsionSpeed(hull, power, weight / stats.maxWeight) })
    }
  }
  // Compare every option to the actual fastest fit, never to a succession
  // of slower replacements. Keep the current layout on an exact tie.
  const byStackCount: { design: HLGDesign; speed: number }[] = []
  let fastest = 0
  const minSpeedRatio = .99
  for (const { systems, stackCount, bound } of candidates.sort((a, b) => b.bound - a.bound)) {
    if (bound < fastest * minSpeedRatio) break
    // A faster fit with no more funnels dominates this candidate.
    if (byStackCount.some((fit, count) => count <= stackCount && fit.speed >= bound)) continue
    const previous = byStackCount[stackCount]?.speed ?? 0
    const components = [...base.components, ...systems.map(part => makeComponent(part, center, 0))]
    const trial = arrangeMachinery(hull, { ...base, components }, mode === 'outfit')
    if (!trial) continue
    const result = calculateHLGStats(hull, trial)
    if (result.totalWeight <= limit && hasOperatingPower(result) && result.speed > previous) {
      byStackCount[stackCount] = { design: trial, speed: result.speed }
      fastest = Math.max(fastest, result.speed)
    }
  }
  const best = byStackCount.find(choice => choice && choice.speed >= fastest * minSpeedRatio)
  if (!best) return original.totalWeight <= limit && hasOperatingPower(original) ? design : undefined
  const layout = (d: HLGDesign) => d.components.filter(c => isMachinery(c.category))
    .map(c => [c.partId, c.cell.c, c.cell.r, c.rotation].join('/')).sort().join('|')
  return layout(best.design) === layout(design) ? design : best.design
}
