import { GUN_MOUNT_HEIGHTS } from '../game/data/gun-mount-geometry'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { isMetricLauncher } from '../game/rendering/metric-armament'
import { firingArcForWeapon } from '../game/simulation/firing-arcs'
import { cellToMount } from './gun-clearance'
import { gunObstructions } from './gun-obstructions'
import {
  HLG_PART_BY_ID, hlgGridSpec, validateHLGDesign,
  type HLGComponentInstance as Component, type HLGDesign, type HLGRotation,
} from './hlg-system'

// Metric launchers sit crosswise at zero degrees. Stow both facing forward.
function stowed(item: Component): HLGRotation {
  return isMetricLauncher(item.partId.replace('part.weapon.', '')) ? 90 : 0
}

function matchingPairs(mounts: Component[]) {
  const singles: Component[] = []
  const pairs: Component[][] = []
  for (const mount of mounts) {
    const match = singles.findIndex(other => other.partId === mount.partId &&
      other.barrels === mount.barrels && (other.mountHeight ?? 0) === (mount.mountHeight ?? 0))
    if (match < 0) singles.push(mount)
    else pairs.push([...singles.splice(match, 1), mount].sort((a, b) => a.cell.c - b.cell.c))
  }
  return { pairs, singles }
}

// Refit the chosen inventory without changing slot membership or firing order.
export function arrangeOutfit(hull: HullCatalogEntry, design: HLGDesign): HLGDesign | null {
  const spec = hlgGridSpec(hull)
  const { centerC, lengthCells, beamCells } = spec
  const group = (name: string) => design.components.filter(c => (HLG_PART_BY_ID[c.partId]?.type ?? c.category) === name)
  const placed = design.components.filter(c => c.category === 'armor' || c.category === 'aux')
  const row = (fraction: number) => spec.topR + Math.round(fraction * (lengthCells - 1) - .5)

  // Validate both sides together, including the actual 3D barrel and deck clearances.
  function place(items: Component[], fraction: number, rotation: HLGRotation = 0, gun = false) {
    const target = row(fraction)
    let fallback: Component[] | undefined
    const offsets = items.length === 2
      ? [...new Set([.34, .38, .29, .23].map(ratio => Math.round(beamCells * ratio)))]
      : [0]
    for (let d = 0; d <= Math.ceil(lengthCells * .16); d++) {
      for (const r of d ? [target - d, target + d] : [target]) {
        for (const offset of offsets) for (const height of gun ? GUN_MOUNT_HEIGHTS : [0]) {
          const batch = items.map((item, i): Component => ({
            ...item, cell: { c: centerC + (i ? offset : -offset), r },
            rotation: offset && rotation !== 90 ? (i ? 90 : 270) : rotation,
            mountHeight: gun ? height : item.mountHeight,
          }))
          const trial = { ...design, components: [...placed, ...batch] }
          if (validateHLGDesign(hull, trial).length) continue
          if (gun && gunObstructions(hull, trial).has(batch[0]!.instanceId)) {
            fallback ??= batch
            continue
          }
          placed.push(...batch)
          return true
        }
      }
    }
    if (!fallback) return false
    placed.push(...fallback)
    return true
  }

  const engineRow = (i: number) => .5 + i * .075
  const boilers = group('boiler')
  const funnels = group('funnel')
  for (const [i, boiler] of boilers.entries()) {
    if (!place([boiler], engineRow(i))) return null
  }
  if (!place(group('turbine'), engineRow(boilers.length), 90)) return null
  if (!place(group('bridge'), hull.shipType === 'battleship' ? .47 : .43)) return null
  for (const [i, funnel] of funnels.entries()) {
    if (!place([funnel], engineRow(i))) return null
  }

  // Start at the ends so inboard turrets can fire over the lower outer ones.
  const guns = group('gun').sort((a, b) => a.cell.r - b.cell.r)
  const forward = Math.ceil(guns.length / 2)
  for (const bow of [true, false]) {
    const battery = bow ? guns.slice(0, forward) : guns.slice(forward).reverse()
    for (const [rank, gun] of battery.entries()) {
      // Leave more barrel clearance in a three-turret battery so the inner
      // mount need not reach the height limit and mask the wing guns.
      const spread = hull.shipType === 'battleship' && battery.length >= 3
      const distance = hull.shipType === 'destroyer' ? .1 + rank * .075 : spread ? .1 + rank * .115 : .12 + rank * .095
      if (!place([gun], bow ? distance : 1 - distance, bow ? 0 : 180, true)) return null
    }
  }
  for (const missile of group('missile')) {
    if (hull.shipType === 'destroyer' && place([missile], .615, 180)) continue
    if (!place([missile], .38) && !place([missile], .71, 180)) return null
  }
  for (const type of ['torpedo', 'secondary', 'aa']) {
    const mounts = group(type).sort((a, b) => a.cell.r - b.cell.r)
    const { pairs, singles } = matchingPairs(mounts)

    for (const [i, single] of singles.entries()) {
      const target = type === 'torpedo' && i === 0 ? .67 : .34
      if (!place([single], target, stowed(single)) && !place([single], 1 - target, stowed(single))) return null
    }
    for (const [i, pair] of pairs.entries()) {
      const fraction = pairs.length === 1 ? .64 : .32 + .4 * i / (pairs.length - 1)
      if (place(pair, fraction, stowed(pair[0]!))) continue
      if (type === 'torpedo' && place(pair, 1 - fraction, stowed(pair[0]!))) continue
      // Narrow destroyers can stow launchers across the centreline in tandem.
      if (type !== 'torpedo') return null
      for (const launcher of pair) {
        const rotation = stowed(launcher)
        if (!place([launcher], fraction, rotation) && !place([launcher], 1 - fraction, rotation) &&
          !place([launcher], .48, rotation)) return null
      }
    }
  }
  if (placed.length !== design.components.length) return null
  const byId = new Map(placed.map(c => [c.instanceId, c]))
  const result = { ...design, components: design.components.map(c => byId.get(c.instanceId)!) }
  // Start at both ends and work inwards. Keep mirrored turrets at the same height.
  const middle = row(.5)
  const gunsByRow = [...guns, ...group('secondary')].map(g => byId.get(g.instanceId)!)
    .sort((a, b) => Math.abs(b.cell.r - middle) - Math.abs(a.cell.r - middle))
  const count = (map: ReturnType<typeof gunObstructions>) => [...map.values()].reduce((n, entry) => n + entry.blockers.length, 0)
  let blocked = gunObstructions(hull, result)
  // Try the nearest clear firing line before raising the pair. A turret can
  // obstruct another even when its own bore is clear, so check both rows.
  function staggerPairs() {
    for (const port of gunsByRow) {
      if (!blocked.size || port.cell.c >= centerC) continue
      const offset = centerC - port.cell.c
      const starboard = gunsByRow.find(g => g.cell.r === port.cell.r && g.cell.c === centerC + offset)
      if (!starboard) continue
      const arcAt = (distance: number) => firingArcForWeapon('secondary', cellToMount(centerC - distance, port.cell.r, spec))
      const arc = arcAt(offset)
      let best = offset
      const move = (distance: number) => {
        port.cell.c = centerC - distance
        starboard.cell.c = centerC + distance
      }
      for (let step = 1; step < beamCells / 2 && blocked.size; step++) {
        for (const distance of [offset + step, offset - step]) {
          if (distance <= 0 || distance > beamCells / 2) continue
          const candidateArc = arcAt(distance)
          if (candidateArc.center !== arc.center || candidateArc.width !== arc.width) continue
          move(distance)
          const next = gunObstructions(hull, result)
          if (count(next) >= count(blocked) || validateHLGDesign(hull, result).length) continue
          best = distance
          blocked = next
          if (!blocked.size) break
        }
      }
      move(best)
    }
  }
  staggerPairs()
  for (const gun of gunsByRow) {
    if (!blocked.has(gun.instanceId)) continue
    const pair = gunsByRow.filter(other => other.cell.r === gun.cell.r &&
      Math.abs(other.cell.c - centerC) === Math.abs(gun.cell.c - centerC))
    let best = gun.mountHeight
    for (const height of GUN_MOUNT_HEIGHTS) {
      if (height <= (best ?? 0)) continue
      for (const item of pair) item.mountHeight = height
      const next = gunObstructions(hull, result)
      if (count(next) < count(blocked) && !validateHLGDesign(hull, result).length) {
        best = height
        blocked = next
        if (!pair.some(item => next.has(item.instanceId))) break
      }
      for (const item of pair) item.mountHeight = best
    }
  }
  staggerPairs()
  return result
}
