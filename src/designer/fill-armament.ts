import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { armamentProfile } from './armament-profile'
import { hasOperatingPower } from './fast-machinery'
import { gunObstructions } from './gun-obstructions'
import { preparePlacement } from './hlg-placement'
import { isTorpedoRack, mountedWeight } from './hlg-slots'
import { calculateHLGStats, HLG_PART_BY_ID, hlgGridSpec, placementRotation, type HLGDesign } from './hlg-system'

// Reinforce existing firing groups without moving any fitted component.
export function fillArmament(hull: HullCatalogEntry, design: HLGDesign, focus: string) {
  const spec = hlgGridSpec(hull)
  const profile = armamentProfile(hull)
  const single = profile.flightDeck === 'full'
  const { centerC, beamCells, lengthCells, topR } = spec
  const area = lengthCells * beamCells
  const blockers = (d: HLGDesign) => [...gunObstructions(hull, d).values()].reduce((n, g) => n + g.blockers.length, 0)
  const baseline = blockers(design)
  let stats = calculateHLGStats(hull, design)
  const roles = profile.priority[0] === 'torpedo' || focus === 'torpedo'
    ? ['torpedo', 'secondary', 'aa'] : ['secondary', 'aa']
  for (const role of roles) {
    const mounts = design.components.filter(c => {
      const part = HLG_PART_BY_ID[c.partId]
      return part?.type === role && (role !== 'torpedo' || isTorpedoRack(part))
    })
    const weightOf = (c: typeof mounts[number]) => mountedWeight(HLG_PART_BY_ID[c.partId]!, c.barrels)
    const source = mounts.sort((a, b) => weightOf(a) - weightOf(b))[0]
    if (!source) continue
    const part = HLG_PART_BY_ID[source.partId]!
    const batch = single ? 1 : 2
    // Scale density with deck size, leaving space for manual edits.
    const target = role === 'aa' ? Math.min(48, mounts.length + 2 * Math.floor(area / (focus === 'aa' ? 440 : 720)))
      : role === 'secondary' ? Math.min(12, Math.ceil(area / 850)) : Math.min(10, Math.ceil(area / 400))
    const weight = batch * weightOf(source)
    const start = profile.flightDeck === 'aft' ? .12 : .18
    const end = profile.flightDeck === 'aft' ? .55 : .82
    const rows = Math.ceil(target / batch)
    let count = mounts.length
    for (let i = 0; i < rows && count + batch <= target; i++) {
      if (stats.totalWeight + weight > stats.maxWeight) break
      const index = i % 2 ? rows - 1 - Math.floor(i / 2) : i / 2
      const r = topR + Math.round((start + (end - start) * (index + .5) / rows) * lengthCells)
      const accepts = preparePlacement(hull, design, part, source.weaponSlot, 0, source.barrels, false,
        single ? undefined : rotation => role === 'secondary' && rotation === 270 ? 90 : rotation)
      for (const ratio of [.35, .29, .40, .20]) {
        const offset = Math.max(1, Math.round(beamCells * ratio))
        const additions = (single ? [offset] : [-offset, offset]).map(delta => {
          const cell = { c: centerC + delta, r }
          return { ...source, instanceId: 'fill.' + role + '.' + r + '.' + delta, cell,
            mountHeight: 0, factoryGallery: false, rotation: placementRotation(spec, part, cell) }
        })
        const first = additions[0]!
        if (!accepts(first.cell, first.rotation)) continue
        const trial = { ...design, components: [...design.components, ...additions] }
        const next = calculateHLGStats(hull, trial)
        if (!hasOperatingPower(next) || blockers(trial) > baseline) continue
        design = trial
        stats = next
        count += batch
        break
      }
    }
  }
  return design
}
