import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { gunObstructions } from './gun-obstructions'
import { hlgGridSpec } from './hlg-grid'
import { HLG_PART_BY_ID } from './hlg-parts'
import { preparePlacement } from './hlg-placement'
import type { HLGDesign } from './hlg-types'

// Flight decks and different beams can place two guns in the same firing lane.
// Keep the prototype heights, bearings and broadside, moving only nearby mounts.
export function clearFactoryLanes(hull: HullCatalogEntry, design: HLGDesign) {
  const { centerC } = hlgGridSpec(hull)
  let blocked = gunObstructions(hull, design)
  for (const { gun, blockers } of blocked.values()) {
    if (!blocked.has(gun.component.instanceId)) continue
    const candidates = [gun, ...blockers.map(b => b.target)]
    move: for (const { component } of candidates) {
      const { cell, partId, weaponSlot, mountHeight, barrels, rotation } = component
      const rest = design.components.filter(c => c !== component)
      const accepts = preparePlacement(hull, { ...design, components: rest }, HLG_PART_BY_ID[partId]!, weaponSlot, mountHeight, barrels)
      for (let step = 1; step <= 12; step++) {
        for (const [dc, dr] of [[step, 0], [-step, 0], [0, step], [0, -step]] as const) {
          const next = { c: cell.c + dc, r: cell.r + dr }
          if (Math.sign(next.c - centerC) !== Math.sign(cell.c - centerC) || !accepts(next, rotation)) continue
          component.cell = next
          const trial = gunObstructions(hull, design)
          if (!trial.has(gun.component.instanceId) && [...trial.keys()].every(id => blocked.has(id))) {
            blocked = trial
            break move
          }
          component.cell = cell
        }
      }
    }
  }
}
