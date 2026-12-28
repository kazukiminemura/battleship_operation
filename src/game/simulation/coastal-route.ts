import { isOnLand, WORLD_SIZE } from './movement'
import { courseBlocked, crossesShore } from './shore-contact'
import type { MapObstacle, ShipEntity, Vec3 } from './types'
import { CHART_SCALE } from '../data/sea-scale'

// A coarse flood from the nearest water cell also works for objectives on land.
// Cache only chart geometry and recent destination fields, never ship progress.
// Retain the original 60 × 60 chart and the same four-cell search radius.
const step = 400 * CHART_SCALE
const width = WORLD_SIZE / step
const centre = (i: number): Vec3 => ({
  x: (i % width + .5) * step, y: (Math.floor(i / width) + .5) * step, z: 0,
})
const distanceSquared = (a: Vec3, b: Vec3) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2
const cellOf = (point: Vec3) => Math.floor(point.y / step) * width + Math.floor(point.x / step)
// Try nearby centres first to avoid expensive visibility tests on cells
// that cannot win. Equal distances still prefer the original row-major ID.
const radius = 4
const diameter = 2 * radius + 1
const search = Array.from({ length: diameter ** 2 }, (_, i) => {
  const x = i % diameter - radius, y = Math.floor(i / diameter) - radius
  // Closest possible approach to the centre from anywhere in our cell.
  const nearest = (v: number) => Math.max(0, Math.abs(v) - .5) * step
  return { offset: y * width + x, minimum: nearest(x) ** 2 + nearest(y) ** 2 }
}).sort((a, b) => a.minimum - b.minimum)

const charts = new WeakMap<MapObstacle[], ReturnType<typeof chart>>()

function chart(islands: MapObstacle[]) {
  const water = Array.from<Vec3 | undefined>({ length: width * width })
  const clearance = step / 2
  for (let i = 0; i < width * width; i++) {
    const p = centre(i)
    if (isOnLand(p.x, p.y, islands)) continue
    if ([-clearance, clearance].some(x => [-clearance, clearance].some(y => isOnLand(p.x + x, p.y + y, islands)))) continue
    water[i] = p
  }
  const edges = water.map((p, i) => p && [i - 1, i + 1, i - width, i + width].filter(n => {
    const neighbor = water[n]
    return neighbor && Math.abs(i % width - n % width) <= 1 && !crossesShore(p, neighbor, islands)
  }))
  // A fixed-size chart admits a dense flood map with one entry per cell.
  // Reuse the FIFO. Each cell enters it at most once per new destination.
  const queue = new Int32Array(water.length)
  const paths = new Map<number, Int32Array>()
  function route(target: Vec3) {
    const cell = cellOf(target)
    const cached = paths.get(cell)
    if (cached) return cached
    const next = new Int32Array(water.length).fill(-1)
    if (paths.size >= 8) paths.delete(paths.keys().next().value!)
    paths.set(cell, next)
    let end = water[cell] ? cell : -1
    if (end === -1) {
      const destination = centre(cell)
      let best = Infinity
      for (let i = 0; i < water.length; i++) {
        const p = water[i]
        if (!p) continue
        const d = distanceSquared(p, destination)
        if (d < best) { end = i; best = d }
      }
    }
    if (end < 0) return next
    next[end] = queue[0] = end
    let count = 1
    for (let head = 0; head < count; head++) {
      const i = queue[head]!
      for (const n of edges[i]!) {
        if (next[n] !== -1) continue
        next[n] = i
        queue[count++] = n
      }
    }
    return next
  }
  return { water, route }
}

export function coastalWaypoint(from: Vec3, target: Vec3, islands: MapObstacle[], hull?: ShipEntity) {
  // A centre line can clear a cape while the beam of a battleship clips it.
  // Near shore, leave the last short leg to local steering rather than making
  // a U-turn to a grid cell farther away than the actual target.
  if (!islands.length) return target
  const rangeSquared = distanceSquared(from, target)
  if (rangeSquared < 800 ** 2) return target
  const blocked = hull
    ? courseBlocked(hull, Math.atan2(target.y - from.y, target.x - from.x), Math.sqrt(rangeSquared), islands)
    : crossesShore(from, target, islands)
  if (!blocked) return target
  let grid = charts.get(islands)
  if (!grid) {
    grid = chart(islands)
    charts.set(islands, grid)
  }
  const next = grid.route(target)
  let start = -1, best = (radius * step) ** 2
  const cell = cellOf(from)
  for (const { offset, minimum } of search) {
    if (minimum > best) break
    const i = cell + offset
    const p = grid.water[i]
    if (!p || next[i] === -1) continue
    const d = distanceSquared(p, from)
    if (d > best || (d === best && start >= 0 && i >= start)) continue
    if (crossesShore(from, p, islands)) continue
    start = i
    best = d
  }
  // Look through several straight segments to avoid steering at every grid corner.
  if (start < 0) return target
  let point = grid.water[start]!
  for (let k = 0; k < 5; k++) {
    const n = next[start]!
    if (n < 0 || n === start) break
    const p = grid.water[n]!
    if (crossesShore(from, p, islands)) break
    point = p
    start = n
  }
  return point
}
