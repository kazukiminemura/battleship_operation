import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { isMachinery } from './design-area'
import { hlgGridSpec, machineryRoom, rotateFootprint } from './hlg-grid'
import { HLG_PART_BY_ID } from './hlg-parts'
import { preparePlacement } from './hlg-placement'
import type { HLGComponentInstance as Component, HLGDesign, HLGCell } from './hlg-types'

// Each bank uses a single model. Fill one transverse row at a time, starting
// at the boundary between the steam supply and the drive and working outwards.
export function arrangeMachinery(hull: HullCatalogEntry, design: HLGDesign, centerStacks = false) {
  const { centerC, topR, lengthCells } = hlgGridSpec(hull)
  const center = topR + Math.floor(lengthCells / 2)
  const room = machineryRoom(hull)
  const rows = room.filter(cell => cell.c === centerC).map(cell => cell.r)
  const halfWidth = room.reduce((width, cell) => Math.max(width, centerC - cell.c), 0)
  const fixed = design.components.filter(c => !isMachinery(c.category))
  const sources: Component[] = [], drives: Component[] = [], stacks: Component[] = []
  for (const item of design.components) {
    const engine = HLG_PART_BY_ID[item.partId]?.engineType
    if (engine === 'boiler' || engine === 'nuclear') sources.push(item)
    else if (engine) drives.push(item)
    else if (item.category === 'funnel') stacks.push(item)
  }
  const base = { ...design, components: fixed }
  function bank(items: Component[], direction: number) {
    const part = HLG_PART_BY_ID[items[0]?.partId ?? '']
    if (!part) return { length: 0, fit: () => [] }
    const rotation = part.fixedRotation ?? 0
    const { w, h } = rotateFootprint(part.footprint, rotation)
    const capacity = Math.max(1, Math.floor((2 * halfWidth + 1) / w))
    const accepts = preparePlacement(hull, base, part)
    const length = Math.ceil(items.length / capacity) * h
    function fit(split: number) {
      const placed: Component[] = []
      let edge = split
      while (placed.length < items.length) {
        const r = edge + (direction * h - 1) / 2
        if (Math.abs(r - center) > rows.length / 2) return
        const remaining = items.length - placed.length
        const line: HLGCell[] = []
        const middle = { c: centerC, r }
        if (Math.min(remaining, capacity) % 2 && accepts(middle, rotation)) line.push(middle)
        for (let x = line.length ? w : Math.ceil(w / 2); x <= halfWidth && line.length + 2 <= remaining; x++) {
          const left = { c: centerC - x, r }, right = { c: centerC + x, r }
          if (!accepts(left, rotation) || !accepts(right, rotation)) continue
          line.push(left, right)
          x += w - 1
        }
        for (const cell of line) placed.push({ ...items[placed.length]!, cell, rotation })
        edge += direction * (line.length ? h : 1)
      }
      return placed
    }
    return { length, fit }
  }

  const fore = bank(sources, -1), aft = bank(drives, 1)
  const ideal = center + Math.round((fore.length - aft.length) / 2)
  const bridge = fixed.find(c => c.category === 'bridge')
  const deckRows = rows.filter(r => !centerStacks || r > (bridge?.cell.r ?? 0))
  // When the bridge covers the nominal boiler room, slide the banks together
  // towards the nearest usable uptake without separating the machinery.
  let target = ideal
  if (sources.length && stacks.length) {
    const accepts = preparePlacement(hull, base, HLG_PART_BY_ID[stacks[0]!.partId]!)
    const middle = ideal - Math.ceil(fore.length / 2)
    const row = [...deckRows].sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))
      .find(r => accepts({ c: centerC, r }, 0))
    if (row !== undefined) target += row - middle
  }
  const splits = rows.filter(r => r - fore.length >= center - rows.length / 2 - 1 &&
    r + aft.length <= center + rows.length / 2 + 1)
  splits.sort((a, b) => Math.abs(a - target) - Math.abs(b - target))
  for (const split of splits) {
    const supply = fore.fit(split)
    if (!supply) continue
    const propulsion = aft.fit(split)
    if (!propulsion) continue
    const trial = { ...design, components: [...fixed, ...supply, ...propulsion] }
    if (!stacks.length) return trial
    const exhaust = supply.length ? supply : propulsion
    const vents = [...new Set(exhaust.map(item => item.cell.r))]
    const distance = (r: number) => Math.min(...vents.map(row => Math.abs(row - r)))
    deckRows.sort((a, b) => distance(a) - distance(b) || Math.abs(a - center) - Math.abs(b - center))
    for (let i = 0; i < stacks.length; i++) {
      const stack = stacks[i]!
      const part = HLG_PART_BY_ID[stack.partId]!
      const accepts = preparePlacement(hull, trial, part)
      const single = deckRows.find(r => accepts({ c: centerC, r }, 0))
      const canPair = !centerStacks && stacks[i + 1]?.partId === stack.partId
      let pair: HLGCell | undefined
      if (canPair && (single === undefined || (sources.length && distance(single) > 0))) {
        for (const r of deckRows) {
          if (single !== undefined && distance(r) >= distance(single)) break
          for (let x = Math.ceil(part.footprint.w / 2); x <= halfWidth; x++) {
            if (accepts({ c: centerC - x, r }, 0) && accepts({ c: centerC + x, r }, 0)) {
              pair = { c: centerC - x, r }
              break
            }
          }
          if (pair) break
        }
      }
      if (pair) {
        trial.components.push({ ...stack, cell: pair },
          { ...stacks[++i]!, cell: { c: 2 * centerC - pair.c, r: pair.r } })
      } else if (single !== undefined) {
        trial.components.push({ ...stack, cell: { c: centerC, r: single } })
      } else return
    }
    return trial
  }
}
