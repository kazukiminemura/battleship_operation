import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { fitsHullClass } from './hlg-parts'
import { isMachinery } from './design-area'
import { hlgGridSpec } from './hlg-grid'
import { findNearestValidCell } from './hlg-placement'
import { makeComponent } from './hlg-slots'
import { calculateHLGStats, propulsionCap, propulsionSpeed } from './hlg-stats'
import type { HLGDesign, HLGPartDefinition as Part, HLGStats } from './hlg-types'

const power = (part: Part) => (part.provides?.power ?? 0) - (part.requires?.power ?? 0)
// Deployment validation alone does not check power for auxiliary equipment.
export function hasOperatingPower(stats: HLGStats) {
  return stats.canDeploy && stats.boilerPowerProvided >= stats.turbinePowerRequired + stats.auxPowerRequired
}

// Extra steam turbines consume boiler capacity. A self-contained drive can
// instead be repeated until the speed cap, beyond which weight only hurts.
function* plants(parts: Part[], demand: number, target: number) {
  const boilers = parts.filter(p => p.engineType === 'boiler' || p.engineType === 'nuclear')
  for (const engine of parts.filter(p => p.category === 'turbine')) {
    const steam = engine.engineType === 'turbine'
    const limit = steam ? 1 : Math.ceil((target + demand) / power(engine))
    for (let n = 1; n <= limit; n++) {
      const drives = Array<Part>(n).fill(engine)
      const net = power(engine) * n - demand
      if (!steam && net >= 0) yield drives
      if (engine.engineType === 'nuclear' || net >= target) continue
      for (const boiler of boilers) {
        const required = demand + n * (engine.requires?.power ?? 0)
        const min = steam ? Math.ceil(required / power(boiler)) : 1
        const max = Math.max(min, Math.ceil((target - net) / power(boiler)))
        for (let count = min; count <= max; count++) {
          if (net + count * power(boiler) >= 0) yield [...drives, ...Array<Part>(count).fill(boiler)]
        }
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
  const engines = keepEngines ? [[]] : plants(parts, stats.auxPowerRequired, propulsionCap(hull.shipType))
  for (const plant of engines) {
    const smoke = plant.reduce((sum, p) => sum + (p.requires?.funnelCapacity ?? 0), stats.smokeRequired)
    const net = plant.reduce((sum, p) => sum + power(p), stats.powerProvided - stats.powerRequired)
    const options = stacksBySmoke.get(smoke) ?? vents(funnels, smoke)
    stacksBySmoke.set(smoke, options)
    for (const stacks of options) {
      const systems = [...plant, ...stacks]
      const weight = systems.reduce((sum, p) => sum + p.weight, stats.totalWeight)
      if (weight > stats.maxWeight) continue
      // Installing machinery can only extend the armored span of the retained equipment.
      candidates.push({ systems, stackCount: stacks.length, bound: propulsionSpeed(hull, net, weight / stats.maxWeight) })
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
    if (result.canDeploy && result.speed > previous) {
      byStackCount[stackCount] = { design: trial, speed: result.speed }
      fastest = Math.max(fastest, result.speed)
    }
  }
  return byStackCount.find(choice => choice && choice.speed >= fastest * minSpeedRatio)?.design
}
