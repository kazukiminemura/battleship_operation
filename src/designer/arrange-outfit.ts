import { armamentProfile } from './armament-profile'
import { usesStarterBatteries } from '../game/data/default-armament'
import { GUN_MOUNT_HEIGHTS } from '../game/data/gun-mount-geometry'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { ballisticProfile } from '../game/simulation/gun-profiles'
import { firingArcForWeapon } from '../game/simulation/firing-arcs'
import { cellToMount } from './gun-clearance'
import { gunObstructions } from './gun-obstructions'
import {
  componentRect, depthMount, HLG_PART_BY_ID, hlgGridSpec, placementRotation, validateHLGDesign,
  type HLGComponentInstance as Component, type HLGDesign, type HLGRotation,
} from './hlg-system'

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

function caliber(gun: Component) {
  return ballisticProfile(gun.partId.replace('part.weapon.', ''))?.caliber ?? 0
}

function mainGuns(design: HLGDesign) {
  return design.components.filter(c => HLG_PART_BY_ID[c.partId]?.type === 'gun').sort((a, b) => a.cell.r - b.cell.r)
}

function forwardCount(hull: HullCatalogEntry, count: number) {
  return armamentProfile(hull).flightDeck === 'aft' ? count : Math.ceil(count / 2)
}

function strongestFirst(a: Component, b: Component) {
  return caliber(b) - caliber(a) || (b.barrels ?? 1) - (a.barrels ?? 1)
}

// Late slot upgrades can change calibers after the battery has been positioned.
export function needsBowRefit(hull: HullCatalogEntry, design: HLGDesign) {
  const guns = mainGuns(design)
  const forward = forwardCount(hull, guns.length)
  return guns.some((gun, i) => (gun.rotation === 0) !== (i < forward) ||
    (i > 0 && strongestFirst(guns[i - 1]!, gun) > 0))
}

// Keep slot membership and firing order intact. If the bow is too narrow,
// retry the original order before sacrificing any of the requested battery.
export function arrangeOutfit(hull: HullCatalogEntry, design: HLGDesign, keepSystems = false): HLGDesign | null {
  const original = mainGuns(design)
  const preferred = [...original].sort(strongestFirst)
  function fit(guns: Component[]) {
    const compact = usesStarterBatteries(hull.templateId) ? arrange(hull, design, true, keepSystems, guns) : null
    if (compact?.clear) return compact
    return arrange(hull, design, false, keepSystems, guns) ?? compact
  }
  const result = fit(preferred)
  if (result?.clear || preferred.every((gun, i) => gun === original[i])) return result?.design ?? null
  const fallback = fit(original)
  return fallback?.clear ? fallback.design : result?.design ?? fallback?.design ?? null
}

function arrange(hull: HullCatalogEntry, design: HLGDesign, compact: boolean, keepSystems: boolean, guns: Component[]) {
  const spec = hlgGridSpec(hull)
  const profile = armamentProfile(hull)
  const { centerC, lengthCells, beamCells } = spec
  const group = (name: string) => design.components.filter(c => (HLG_PART_BY_ID[c.partId]?.type ?? c.category) === name)
  const placed = design.components.filter(c => keepSystems ? c.category !== 'weapon' : c.category === 'armor' || c.category === 'aux')
  const row = (fraction: number) => spec.topR + Math.round(fraction * (lengthCells - 1) - .5)

  // Validate both sides together, including the actual 3D barrel and deck clearances.
  function place(items: Component[], fraction: number, rotation?: HLGRotation, bow?: boolean) {
    const gun = bow !== undefined
    const bridge = gun && placed.find(c => c.category === 'bridge')
    const target = row(fraction)
    let fallback: Component[] | undefined
    const offsets = items.length === 2
      ? [...new Set([.34, .38, .29, .23].map(ratio => Math.round(beamCells * ratio)))]
      : profile.flightDeck === 'full' && items[0]?.category === 'weapon'
        ? [.24, .36, .48].map(x => -Math.round(x * beamCells)) : [0]
    for (let d = 0; d <= Math.ceil(lengthCells * .16); d++) {
      for (const r of d ? [target - d, target + d] : [target]) {
        if (gun && (r + .5 <= spec.topR + (lengthCells - 1) / 2) !== bow) continue
        if (bridge && (r < bridge.cell.r) !== bow) continue
        for (const offset of offsets) for (const height of gun ? GUN_MOUNT_HEIGHTS : [0]) {
          const batch = items.map((item, i): Component => {
            const cell = { c: centerC + (i ? offset : -offset), r }
            return {
              ...item, cell, rotation: placementRotation(spec, HLG_PART_BY_ID[item.partId]!, cell, rotation),
              mountHeight: gun ? height : item.mountHeight,
            }
          })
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

  if (!keepSystems) {
    const boilers = group('boiler')
    const funnels = group('funnel')
    // Pack additional turbines behind the boilers without stretching the
    // requested positions beyond the engine room on long multi-shaft plants.
    const engines = group('turbine')
    const engineRow = (i: number) => .5 + i * (.15 / Math.max(2, boilers.length))
    const machinery = [...boilers, ...engines]
    const lengths = machinery.map(item => componentRect(item, HLG_PART_BY_ID[item.partId]!).h)
    let start = (lengthCells - 1 - lengths.reduce((sum, h) => sum + h, 0)) / 2
    for (const [i, item] of machinery.entries()) {
      const length = lengths[i]!
      if (!place([item], engines.length > 1 ? (start + length / 2) / (lengthCells - 1) : engineRow(i))) return null
      start += length
    }
    if (!place(group('bridge'), hull.shipType === 'battleship' ? .47 : .43)) return null
    for (const [i, funnel] of funnels.entries()) {
      if (!place([funnel], engineRow(i))) return null
    }
  }

  // Keep a clear projection lane beyond the guns for fixed anti-submarine racks.
  for (const rack of group('torpedo')) {
    const role = depthMount(HLG_PART_BY_ID[rack.partId]!)
    if (role && !place([rack], role === 'rocket' ? .03 : .975)) return null
  }
  // Start at the ends so inboard turrets can fire over the lower outer ones.
  const forward = forwardCount(hull, guns.length)
  function mainBattery() {
    for (const bow of [true, false]) {
      const battery = bow ? guns.slice(0, forward) : guns.slice(forward).reverse()
      for (const [rank, gun] of battery.entries()) {
        // Leave more barrel clearance in a three-turret battery so the inner
        // mount need not reach the height limit and mask the wing guns.
        const spread = hull.shipType === 'battleship' && battery.length >= 3
        const distance = compact && !profile.flightDeck ? .26 + rank * .06
          : profile.gunStart + rank * (hull.shipType === 'destroyer' ? .075 : spread ? .115 : .095)
        if (!place([gun], bow ? distance : 1 - distance, 0, bow)) return false
      }
    }
    return true
  }
  function wingBattery(type: 'torpedo' | 'secondary' | 'aa') {
    const targets = type === 'torpedo' ? profile.torpedoes : type === 'aa' ? profile.aa : [.32, .68]
    const mounts = group(type).filter(item => !depthMount(HLG_PART_BY_ID[item.partId]!)).sort((a, b) => a.cell.r - b.cell.r)
    // The port runway precludes mirrored pairs on full-deck carriers.
    const { pairs, singles } = profile.flightDeck === 'full' ? { pairs: [], singles: mounts } : matchingPairs(mounts)

    for (const [i, single] of singles.entries()) {
      const target = targets[i % targets.length]!
      if (!place([single], target) && !place([single], 1 - target)) return false
    }
    for (const [i, pair] of pairs.entries()) {
      const fraction = targets[i % targets.length]!
      if (place(pair, fraction)) continue
      if (type === 'torpedo' && place(pair, 1 - fraction)) continue
      // Narrow destroyers can stow launchers across the centreline in tandem.
      if (type !== 'torpedo') return false
      for (const launcher of pair) {
        if (!place([launcher], fraction) && !place([launcher], 1 - fraction) &&
          !place([launcher], .48)) return false
      }
    }
    return true
  }
  for (const type of new Set([...profile.priority, 'gun', 'torpedo', 'aa', 'secondary'] as const)) {
    if (!(type === 'gun' ? mainBattery() : wingBattery(type))) return null
  }
  for (const missile of group('missile')) {
    if (hull.shipType === 'destroyer' && place([missile], .615)) continue
    if (!place([missile], .38) && !place([missile], .71)) return null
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
      const arcAt = (distance: number) => firingArcForWeapon('secondary', cellToMount(centerC - distance, port.cell.r, spec), port.rotation)
      const arc = arcAt(offset)
      let best = offset
      const move = (distance: number) => {
        port.cell.c = centerC - distance
        starboard.cell.c = centerC + distance
      }
      // The editable deck extends beyond the legacy ±1 mount coordinates.
      for (let step = 1; step < centerC && blocked.size; step++) {
        for (const distance of [offset + step, offset - step]) {
          if (distance <= 0 || distance > centerC) continue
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
  return { design: result, clear: !blocked.size }
}
