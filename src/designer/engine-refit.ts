import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { engineSeries } from '../game/data/propulsion'
import { HLG_PART_BY_ID } from './hlg-parts'
import { canPlaceHLGPart, findNearestValidCell, layoutIssue } from './hlg-placement'
import type { HLGComponentInstance, HLGDesign, HLGPartDefinition } from './hlg-types'

export function engineUpgrades(current: HLGPartDefinition, available: HLGPartDefinition[]) {
  const models = engineSeries.find(series => series.key === current.engineType)?.models
  if (!models) return []
  const index = models.findIndex(model => model.partId === current.partId)
  if (index < 0) return []
  return models.slice(index + 1).map(model => HLG_PART_BY_ID[model.partId]!).filter(part => available.includes(part))
}

// A plant cannot mix grades. Keep the original order and IDs for selection and undo.
export function refitEngines(hull: HullCatalogEntry, design: HLGDesign, target: HLGPartDefinition) {
  if (!target.engineType) return
  const group: HLGComponentInstance[] = []
  const trial: HLGDesign = { ...design, components: [] }
  for (const item of design.components) {
    if (HLG_PART_BY_ID[item.partId]?.engineType === target.engineType) group.push(item)
    else trial.components.push(item)
  }
  if (!group.length) return
  const rotation = target.fixedRotation ?? 0
  const replacements = new Map<HLGComponentInstance, HLGComponentInstance>()
  function install(item: HLGComponentInstance, cell: HLGComponentInstance['cell']) {
    const next = { ...item, cell, rotation, partId: target.partId }
    trial.components.push(next)
    replacements.set(item, next)
  }
  // Reserve every position that still fits before looking for nearby free cells.
  for (const item of group) {
    if (canPlaceHLGPart(hull, trial, target, item.cell, rotation)) install(item, item.cell)
  }
  for (const item of group) {
    if (replacements.has(item)) continue
    const cell = findNearestValidCell(hull, trial, target, item.cell, rotation)
    if (!cell) return
    install(item, cell)
  }
  const next = { ...design, components: design.components.map(item => replacements.get(item) ?? item) }
  return layoutIssue(hull, next) ? undefined : next
}
