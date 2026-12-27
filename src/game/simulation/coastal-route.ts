import { isOnLand, WORLD_SIZE } from './movement'
import { courseBlocked, firstShoreImpact } from './shore-contact'
import type { MapObstacle, ShipEntity, Vec3 } from './types'
import { CHART_SCALE } from '../data/sea-scale'

// A coarse flood from the nearest water cell also works for objectives on land.
// Cache only chart geometry and a single destination field, never ship progress.
// Retain the original 60 × 60 chart and the same four-cell search radius.
const step = 400 * CHART_SCALE
const width = WORLD_SIZE / step
const centre = (i: number): Vec3 => ({
  x: (i % width + .5) * step, y: (Math.floor(i / width) + .5) * step, z: 0,
})
const distance = (a: Vec3, b: Vec3) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2
const charts = new WeakMap<MapObstacle[], ReturnType<typeof chart>>()

function chart(islands: MapObstacle[]) {
  const water = new Map<number, Vec3>()
  const clearance = step / 2
  for (let i = 0; i < width * width; i++) {
    const p = centre(i)
    if (isOnLand(p.x, p.y, islands)) continue
    if ([-clearance, clearance].some(x => [-clearance, clearance].some(y => isOnLand(p.x + x, p.y + y, islands)))) continue
    water.set(i, p)
  }
  const edges = new Map<number, number[]>()
  for (const [i, p] of water) {
    edges.set(i, [i - 1, i + 1, i - width, i + width].filter(n => {
      const neighbor = water.get(n)
      return neighbor && Math.abs(i % width - n % width) <= 1 && !firstShoreImpact(p, neighbor, islands)
    }))
  }
  // Ships pursue different contacts in the same tick. Reuse their flood maps
  // instead of invalidating every route whenever the active contact changes.
  const paths = new Map<number, Map<number, number>>()
  function route(target: Vec3) {
    const cell = Math.floor(target.y / step) * width + Math.floor(target.x / step)
    const cached = paths.get(cell)
    if (cached) return cached
    const next = new Map<number, number>()
    if (paths.size >= 8) paths.delete(paths.keys().next().value!)
    paths.set(cell, next)
    const destination = centre(cell)
    let end = -1, best = Infinity
    for (const [i, p] of water) {
      const d = distance(p, destination)
      if (d < best) { end = i; best = d }
    }
    if (end < 0) return next
    next.set(end, end)
    const queue = [end]
    for (const i of queue) {
      for (const n of edges.get(i)!) {
        if (next.has(n)) continue
        next.set(n, i)
        queue.push(n)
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
  if (!islands.length || distance(from, target) < 800 ** 2) return target
  const blocked = hull
    ? courseBlocked(hull, Math.atan2(target.y - from.y, target.x - from.x), Math.sqrt(distance(from, target)), islands)
    : firstShoreImpact(from, target, islands)
  if (!blocked) return target
  const grid = charts.get(islands) ?? chart(islands)
  charts.set(islands, grid)
  const next = grid.route(target)
  let start = -1, best = Infinity
  const cell = Math.floor(from.y / step) * width + Math.floor(from.x / step)
  for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
    const i = cell + y * width + x
    const p = grid.water.get(i)
    if (!p) continue
    const d = distance(p, from)
    if (d < best && d <= (4 * step) ** 2 && next.has(i) && !firstShoreImpact(from, p, islands)) { start = i; best = d }
  }
  // Look through several straight segments to avoid steering at every grid corner.
  let point = grid.water.get(start) ?? target
  for (let k = 0; k < 5; k++) {
    const n = next.get(start)
    if (n === undefined || n === start) break
    const p = grid.water.get(n)!
    if (firstShoreImpact(from, p, islands)) break
    point = p
    start = n
  }
  return point
}
