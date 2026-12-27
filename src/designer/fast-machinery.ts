import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { fitsHullClass, HLG_PART_BY_ID } from './hlg-parts'
import { isMachinery } from './design-area'
import { hlgCellZones, hlgGridSpec, rotateFootprint } from './hlg-grid'
import { findNearestValidCell } from './hlg-placement'
import { makeComponent } from './hlg-slots'
import { calculateHLGStats, propulsionPlant, propulsionSpeed } from './hlg-stats'
import type { HLGDesign, HLGPartDefinition as Part, HLGStats } from './hlg-types'

// Deployment validation alone does not check power for auxiliary equipment.
export function hasOperatingPower(stats: HLGStats) {
  return stats.canDeploy && stats.powerProvided >= stats.powerRequired
    && stats.steamSupply + stats.nuclearOutput >= stats.turbinePowerRequired
}

// Keep a single central line of machinery for the organized layout. Surplus boiler steam
// cannot turn the shafts faster, so size each set for its turbine count.
function* plants(parts: Part[], demand: number, budget: number, room: number) {
  const boilers = parts.filter(p => p.engineType === 'boiler' || p.engineType === 'nuclear')
  for (const engine of parts.filter(p => p.category === 'turbine')) {
    const length = rotateFootprint(engine.footprint, engine.fixedRotation ?? 0).h
    if (engine.engineType !== 'turbine') {
      for (let n = 1; n * engine.weight <= budget && n * length <= room; n++) {
        if (n * engine.provides!.power! >= demand) yield Array<Part>(n).fill(engine)
      }
      continue
    }
    for (const boiler of boilers) {
      for (let n = 1; ; n++) {
        const required = demand + n * engine.requires!.power!
        const count = Math.ceil(required / boiler.provides!.power!)
        if (n * engine.weight + count * boiler.weight > budget || n * length + count * boiler.footprint.h > room) break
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

export function fastMachinery(hull: HullCatalogEntry, design: HLGDesign, parts: Part[], keepEngines = false) {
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
  const funnels = parts.filter(p => p.category === 'funnel' && fitsHullClass(p, hull))
  const stacksBySmoke = new Map<number, Part[][]>()
  const candidates = []
  const retained = propulsionPlant(base.components.map(c => HLG_PART_BY_ID[c.partId]!).filter(Boolean))
  let room = 0
  for (let r = 0; r < spec.rows; r++) if (hlgCellZones(hull, { c: spec.centerC, r }).includes('mid')) room++
  const engines = keepEngines ? [[]] : plants(parts, stats.auxPowerRequired, stats.maxWeight - stats.totalWeight, room)
  for (const plant of engines) {
    const smoke = plant.reduce((sum, p) => sum + (p.requires?.funnelCapacity ?? 0), stats.smokeRequired)
    const power = propulsionPlant(plant, retained)
    const plantWeight = plant.reduce((sum, p) => sum + p.weight, stats.totalWeight)
    const options = stacksBySmoke.get(smoke) ?? vents(funnels, smoke)
    stacksBySmoke.set(smoke, options)
    for (const stacks of options) {
      const weight = stacks.reduce((sum, p) => sum + p.weight, plantWeight)
      if (weight > stats.maxWeight) continue
      // Installing machinery can only extend the armored span of the retained equipment.
      candidates.push({ systems: [...plant, ...stacks], stackCount: stacks.length, bound: propulsionSpeed(hull, power, weight / stats.maxWeight) })
    }
  }
  // Compare every option to the actual fastest fit, never to a succession
  // of slower replacements. Keep the current layout on an exact tie.
  const byStackCount: { design: HLGDesign; speed: number }[] = []
  let fastest = 0
  if (hasOperatingPower(original)) {
    const installed = design.components.filter(c => c.category === 'funnel')
    byStackCount[installed.length] = { design, speed: original.speed }
    fastest = original.speed
  }
  const minSpeedRatio = .99
  for (const { systems, stackCount, bound } of candidates.sort((a, b) => b.bound - a.bound)) {
    if (bound < fastest * minSpeedRatio) break
    const previous = byStackCount[stackCount]?.speed ?? 0
    if (bound <= previous) continue
    const trial = { ...base, components: [...base.components] }
    if (!systems.every(p => install(trial, p))) continue
    const result = calculateHLGStats(hull, trial)
    if (hasOperatingPower(result) && result.speed > previous) {
      byStackCount[stackCount] = { design: trial, speed: result.speed }
      fastest = Math.max(fastest, result.speed)
    }
  }
  return byStackCount.find(choice => choice && choice.speed >= fastest * minSpeedRatio)?.design
}
