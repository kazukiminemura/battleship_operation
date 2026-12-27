import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { GUN_MOUNT_HEIGHTS, normalizedMountHeight } from '../game/data/gun-mount-geometry'
import { oppositeWeapon } from './design-placement'
import { gunObstructions } from './gun-obstructions'
import { HLG_PART_BY_ID, validateHLGDesign, type HLGDesign } from './hlg-system'

/** A blocked gun must be at least one step above every turret in its line of fire. */
export function adjustGunHeights(hull: HullCatalogEntry, design: HLGDesign, mirror: boolean) {
  const initial = gunObstructions(hull, design)
  if (!initial.size) return validateHLGDesign(hull, design).length ? null : design
  const step = GUN_MOUNT_HEIGHTS[1] - GUN_MOUNT_HEIGHTS[0]
  const max = GUN_MOUNT_HEIGHTS[GUN_MOUNT_HEIGHTS.length - 1]!
  const groups = new Map<string, number>()
  const original: number[] = []
  for (const item of design.components) {
    const type = HLG_PART_BY_ID[item.partId]?.type
    if ((type !== 'gun' && type !== 'secondary') || groups.has(item.instanceId)) continue
    const index = original.length
    groups.set(item.instanceId, index)
    original.push(normalizedMountHeight(item.mountHeight))
    const mate = mirror && oppositeWeapon(hull, design, item)
    if (mate) groups.set(mate.instanceId, index)
  }

  // Try both raising the obstructed gun and lowering the blocker. Propagate
  // limits along a row so that a fix at one end cannot undo a previous fix.
  function solve(raise: boolean) {
    const delta = raise ? step : -step
    const heights = [...original]
    const limits: number[] = original.map(() => raise ? max : 0)
    let trial = design
    // Each pass moves a height towards its limit or tightens a limit.
    // Both can advance at most one full height range per group.
    const maxPasses = 2 * original.length * GUN_MOUNT_HEIGHTS.length
    for (let pass = 0; pass <= maxPasses; pass++) {
      const blocked = pass ? gunObstructions(hull, trial) : initial
      if (!blocked.size) return validateHLGDesign(hull, trial).length ? null : trial
      for (const { gun, blockers } of blocked.values()) {
        const a = groups.get(gun.component.instanceId)!
        for (const { target } of blockers) {
          const b = groups.get(target.component.instanceId)!
          if (a === b) return null
          if (heights[a]! > heights[b]!) continue
          const primary = raise ? a : b
          const fallback = raise ? b : a
          const wanted = heights[fallback]! + delta
          if (raise ? wanted <= limits[primary]! : wanted >= limits[primary]!) {
            heights[primary] = wanted
          } else {
            const bound = limits[primary]! - delta
            if (bound < 0 || bound > max || bound === limits[fallback]) return null
            limits[fallback] = bound
            heights[fallback] = bound
          }
        }
      }
      trial = { ...design, components: design.components.map(item => {
        const index = groups.get(item.instanceId)
        if (index == null) return item
        return heights[index] === original[index] ? item : { ...item, mountHeight: heights[index]! }
      }) }
    }
    return null
  }
  const raised = solve(true)
  const lowered = solve(false)
  if (!raised || !lowered) return raised ?? lowered
  const edits = (candidate: HLGDesign) => candidate.components.filter((item, i) => item !== design.components[i]).length
  return edits(lowered) < edits(raised) ? lowered : raised
}
