import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { normalizedMountHeight } from '../game/data/gun-mount-geometry'
import { firingArcForWeapon, isDirectionWithinFiringArc } from '../game/simulation/firing-arcs'
import { gunBlocksShot } from '../game/simulation/gun-line-of-fire'
import { cellToMount, gunClearance } from './gun-clearance'
import { HLG_PART_BY_ID, hlgGridSpec, type HLGDesign } from './hlg-system'

/** Straight ahead and astern at the design orientation, before any combat traverse. */
export function gunObstructions(hull: HullCatalogEntry, design: HLGDesign) {
  const spec = hlgGridSpec(hull)
  const guns = design.components.flatMap(component => {
    const part = HLG_PART_BY_ID[component.partId]
    if (part?.type !== 'gun' && part?.type !== 'secondary') return []
    const { c, r } = component.cell
    const arc = firingArcForWeapon(part.type, cellToMount(c, r, spec))
    const body = gunClearance(component, part, hull, spec).housing
    if (!body) return []
    // Plan rows run aft; the simulation's local X runs forward.
    const box = { x: -body.y - body.l / 2, z: body.x + body.w / 2, halfX: body.l / 2, halfZ: body.w / 2, c: 1, s: 0 }
    return [{ component, name: part.name, x: -r - .5, z: c + .5, height: normalizedMountHeight(component.mountHeight),
      box, arc }]
  }).sort((a, b) => a.x - b.x)
  const blocked = new Map<string, { gun: typeof guns[number]; blockers: { direction: string; target: typeof guns[number] }[] }>()
  const reversed = [...guns].reverse()
  for (const gun of guns) {
    const blockers = []
    for (const sign of [1, -1]) {
      if (!isDirectionWithinFiringArc(sign > 0 ? 0 : Math.PI, gun.arc)) continue
      const target = (sign > 0 ? guns : reversed).find(other => gunBlocksShot(gun, other, sign * spec.rows, 0, other.box))
      if (target) blockers.push({ direction: sign > 0 ? '前方' : '後方', target })
    }
    if (blockers.length) blocked.set(gun.component.instanceId, { gun, blockers })
  }
  return blocked
}
