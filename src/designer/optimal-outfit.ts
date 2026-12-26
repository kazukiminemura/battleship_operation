import type { HullCatalogEntry } from '../game/data/hull-catalog'
import {
  calculateHLGStats, defaultHLGDesign, depthMount, findNearestValidCell, HLG_PART_BY_ID, hlgGridSpec,
  type HLGDesign, type HLGPartDefinition,
} from './hlg-system'
import { arrangeOutfit } from './arrange-outfit'
import { quickOutfit } from './quick-outfit'

const priorities = {
  destroyer: ['torpedo', 'aa', 'gun'],
  cruiser: ['aa', 'gun', 'torpedo'],
  battleship: ['gun', 'aa', 'torpedo'],
} as const

// Compare boiler combinations with the class turbine. Extra turbines draw more
// power than they supply under the current propulsion formula.
function improveSpeed(hull: HullCatalogEntry, base: HLGDesign, parts: HLGPartDefinition[]) {
  const spec = hlgGridSpec(hull)
  const preferred = { c: spec.centerC, r: spec.topR + Math.round(spec.lengthCells * .7) }
  let best = base
  let fastest = calculateHLGStats(hull, base).speed
  for (const boiler of parts.filter(p => p.category === 'boiler')) {
    const candidate = { ...base, components: [...base.components] }
    function install(part: HLGPartDefinition) {
      const cell = findNearestValidCell(hull, candidate, part, preferred)
      if (!cell) return false
      candidate.components.push({
        instanceId: 'engine.' + candidate.components.length, partId: part.partId,
        category: part.category, cell, rotation: 0,
      })
      return true
    }
    // Two additional heavy boilers reach the speed cap even on a battleship.
    for (let i = 0; i < 2; i++) {
      const before = calculateHLGStats(hull, candidate)
      if (before.totalWeight + boiler.weight > before.maxWeight || !install(boiler)) break
      const deficit = before.smokeRequired + (boiler.requires?.funnelCapacity ?? 0) - before.smokeProvided
      if (deficit > 0) {
        const funnels = parts.filter(p => p.category === 'funnel' && (p.provides?.smokeExhaust ?? 0) >= deficit)
        if (!funnels.sort((a, b) => a.weight - b.weight).some(install)) break
      }
      const stats = calculateHLGStats(hull, candidate)
      if (!stats.canDeploy || stats.speed <= before.speed) break
      if (stats.speed > fastest) {
        fastest = stats.speed
        best = { ...candidate, components: [...candidate.components] }
      }
    }
  }
  return best
}

function output(part: HLGPartDefinition) {
  return ((part.firepower ?? 0) + (part.antiAir ?? 0)) * (part.accuracy ?? 1) / (part.reload || 1)
}

// Keep each weapon group on a single model and retain its existing firing positions.
function upgradeGroups(hull: HullCatalogEntry, design: HLGDesign, parts: HLGPartDefinition[]) {
  const weapons = parts.filter(p => p.type && p.ammo).sort((a, b) => output(b) - output(a))
  const slots = new Set(design.components.map(c => c.weaponSlot))
  for (const slot of slots) {
    if (slot == null) continue
    const current = HLG_PART_BY_ID[design.components.find(c => c.weaponSlot === slot)!.partId]!
    for (const part of weapons) {
      if (output(part) <= output(current)) break
      if (part.type !== current.type || depthMount(part) !== depthMount(current) || (part.firepower ?? 0) < (current.firepower ?? 0) ||
        (part.antiAir ?? 0) < (current.antiAir ?? 0)) continue
      const components = design.components.map(c => c.weaponSlot === slot
        ? { ...c, partId: part.partId, barrels: part.barrels } : c)
      const next = { ...design, components }
      if (calculateHLGStats(hull, next).canDeploy) {
        design = next
        break
      }
    }
  }
  return design
}

export function optimalOutfit(hull: HullCatalogEntry, current: HLGDesign, available: HLGPartDefinition[]) {
  const base = defaultHLGDesign(hull)
  base.components.forEach((c, i) => { c.instanceId = 'optimal.' + i })
  base.armorPlan = current.armorPlan
  base.components.push(...current.components.filter(c => c.category === 'aux' || c.category === 'armor'))
  const parts = available.filter(p => p.allowedShipClasses.includes(hull.shipType))
  if (!base.components.every(c => parts.some(p => p.partId === c.partId)) ||
    !calculateHLGStats(hull, base).canDeploy) return null

  let design = improveSpeed(hull, base, parts)
  const engine = calculateHLGStats(hull, design)
  if (engine.boilerPowerProvided < engine.turbinePowerRequired + engine.auxPowerRequired) return null
  design = upgradeGroups(hull, design, parts)
  return completeOutfit(hull, design, parts)
}

function completeOutfit(hull: HullCatalogEntry, design: HLGDesign, parts: HLGPartDefinition[]) {
  const spec = hlgGridSpec(hull)
  // Only researched models may fill the optional batteries absent from a new hull.
  for (const type of ['secondary', 'missile'] as const) {
    if (type === 'secondary' && hull.shipType === 'destroyer') continue
    const part = parts.filter(p => p.type === type && p.ammo).sort((a, b) => output(b) - output(a))[0]
    if (!part) continue
    const count = type === 'missile' ? 1 : hull.shipType === 'battleship' ? 4 : 2
    const slot = Math.max(...design.components.map(c => c.weaponSlot ?? -1)) + 1
    const components = [...design.components]
    for (let i = 0; i < count; i++) {
      const weaponSlot = slot + i % 2
      const cell = findNearestValidCell(hull, { ...design, components }, part,
        { c: spec.centerC, r: spec.topR + 25 }, 0, weaponSlot)
      if (!cell) break
      components.push({ instanceId: 'optimal.' + type + i, partId: part.partId,
        category: 'weapon', cell, rotation: 0, weaponSlot, barrels: part.barrels })
    }
    if (components.length === design.components.length + count && calculateHLGStats(hull, { ...design, components }).canDeploy) {
      design = { ...design, components }
    }
  }
  const candidates = [design]
  // Limit additions to two balanced sets so the player retains room to customize.
  for (let round = 0; round < 2; round++) {
    for (const role of priorities[hull.shipType]) {
      const result = quickOutfit(hull, design, role)
      if ('design' in result) {
        design = result.design
        candidates.push(design)
      }
    }
  }
  // Retry with fewer optional additions instead of returning an asymmetric layout.
  for (const candidate of candidates.reverse()) {
    const arranged = arrangeOutfit(hull, candidate)
    if (arranged) return arranged
  }
  return null
}
