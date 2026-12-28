import type { MapObstacle } from '../simulation/types'
import { CHART_SCALE, WORLD_SIZE, chartPoint, type ChartOrigin } from './sea-scale'

export const COAST_SPAN = 16_000
export const SAILING_MARGIN = 1_000

// Original fictional coast profiles: long capes, deep bays, and uneven headlands.
const PROFILES = [
  [1, .96, .78, .43, .32, .63, .91, .88, 1, .71, .35, .28, .57, .93, .87, .96],
  [.82, 1, .9, .72, .43, .29, .55, .85, .97, .83, .69, .38, .31, .65, .92, .85],
  [.95, .88, .59, .27, .39, .77, .98, .9, .72, .49, .3, .65, .92, .81, .62, .91],
]

// Generated polygons are shared by all ticks of a stage. Keep the broad-phase
// bounds outside the saved state and leave arbitrary caller polygons uncached.
type Coast = readonly { x: number; y: number }[]
const coastBounds = new WeakMap<Coast, { left: number; right: number; top: number; bottom: number }>()

export function naturalCoastline(obstacle: MapObstacle, variant: number, minimumRadius = 0): { x: number; y: number }[] {
  const profile = PROFILES[Math.abs(variant) % PROFILES.length]!
  const points = Array.from({ length: 96 }, (_, i) => {
    const sample = i / 96 * profile.length
    const j = Math.floor(sample), t = sample - j
    const eased = t * t * (3 - 2 * t)
    const r = profile[j]! * (1 - eased) + profile[(j + 1) % profile.length]! * eased
    const angle = i * Math.PI / 48
    const detail = 1 + .035 * Math.sin(angle * 13 + variant) + .018 * Math.cos(angle * 23 - variant)
    const radius = Math.max(minimumRadius, r * detail)
    return {
      x: obstacle.x + Math.cos(angle) * obstacle.rx * radius,
      y: obstacle.y + Math.sin(angle) * obstacle.ry * radius,
    }
  })
  return indexCoast(points)
}

// Source simplification can move a clipped endpoint by 32 chart units.
const cropTolerance = 32 * CHART_SCALE
const cropSpan = COAST_SPAN * CHART_SCALE

function cropSide(a: number, b: number, start: number) {
  if (Math.max(a, b) <= start + cropTolerance) return -1
  return Math.min(a, b) >= start + cropSpan - cropTolerance ? 1 : 0
}

function clippedEdge(a: Coast[number], b: Coast[number], origin: ChartOrigin) {
  const dx = Math.abs(b.y - a.y) > 2 * cropTolerance ? cropSide(a.x, b.x, origin.x) : 0
  const dy = Math.abs(b.x - a.x) > 2 * cropTolerance ? cropSide(a.y, b.y, origin.y) : 0
  if (!dx && !dy) return null
  const offset = dx ? origin.x : origin.y
  const room = (dx + dy < 0 ? offset : WORLD_SIZE - offset - cropSpan) - SAILING_MARGIN
  const length = Math.hypot(b.x - a.x, b.y - a.y)
  // Cut inward if extending land would narrow the sailing lane.
  const depth = room > 0 ? Math.min(length * .24, room, 12_000) : -Math.min(length * .16, 1_000)
  return { dx, dy, length, depth }
}

// Only reshape edges that close the polygon against the source chart boundary.
export function campaignCoast(outline: number[][], origin: ChartOrigin) {
  const points = outline.map(([x, y]) => chartPoint(origin, x!, y!))
  const edges = points.map((a, i) => clippedEdge(a, points[(i + 1) % points.length]!, origin))
  if (!edges.some(Boolean)) return indexCoast(points)
  const coast: { x: number; y: number }[] = []
  points.forEach((a, i) => {
    const prev = edges[(i + edges.length - 1) % edges.length]
    const edge = edges[i]
    if (!edge) {
      coast.push(a)
      return
    }
    const next = (i + 1) % edges.length
    const b = points[next]!
    const { length, depth, dx, dy } = edge
    const steps = Math.max(4, Math.ceil(length / 550))
    const joinedStart = depth > 0 && prev && prev.depth > 0
    const joinedEnd = depth > 0 && (edges[next]?.depth ?? 0) > 0
    if (joinedStart && prev.dx === dx) {
      const reach = (prev.depth + depth) * .3
      coast.push({ x: a.x + dx * reach, y: a.y + dy * reach })
    } else if (joinedStart) {
      // Join perpendicular cuts around the outside of the source corner.
      for (let k = 0; k <= 8; k++) {
        const angle = k * Math.PI / 16
        const radius = .5 + .07 * Math.sin(k * 1.7 + i)
        const from = prev.depth * radius * Math.cos(angle)
        const to = depth * radius * Math.sin(angle)
        coast.push({ x: a.x + prev.dx * from + dx * to, y: a.y + prev.dy * from + dy * to })
      }
    } else coast.push(a)
    for (let j = 1; j < steps; j++) {
      const t = j / steps
      const tip = Math.min(joinedStart ? 1 : t * 3, joinedEnd ? 1 : (1 - t) * 3)
      const phase = (a.x - origin.x + a.y - origin.y + length * t) / 1000
      const relief = .56 + .23 * Math.sin(phase * .21) + .12 * Math.sin(phase * .49)
        + .06 * Math.cos(phase * 1.13) + .03 * Math.sin(phase * 2.51)
      const reach = depth * relief * (depth < 0 ? tip : Math.sqrt(tip * (2 - tip)))
      coast.push({ x: a.x + (b.x - a.x) * t + dx * reach, y: a.y + (b.y - a.y) * t + dy * reach })
    }
  })
  return indexCoast(coast)
}

// Each section owns the edges ending at [start, end). Include the previous
// vertex in its bounds, especially the closing edge of the entire island.
type Section = { start: number; end: number; left: number; right: number; top: number; bottom: number }
const sections = new WeakMap<Coast, Section[]>()

export function coastSections(points: Coast): readonly Section[] {
  return sections.get(points) ?? [{ start: 0, end: points.length, left: -Infinity, right: Infinity, top: -Infinity, bottom: Infinity }]
}

function indexCoast(points: { x: number; y: number }[]) {
  const xs = points.map(p => p.x), ys = points.map(p => p.y)
  const spans: Section[] = []
  for (let start = 0; start < points.length; start += 16) {
    const end = Math.min(start + 16, points.length)
    const previous = points.at(start - 1)!
    const x = xs.slice(start, end), y = ys.slice(start, end)
    spans.push({ start, end, left: Math.min(previous.x, ...x), right: Math.max(previous.x, ...x),
      top: Math.min(previous.y, ...y), bottom: Math.max(previous.y, ...y) })
  }
  sections.set(points, spans)
  coastBounds.set(points, { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) })
  return points
}

export function outsideCoastBounds(x: number, y: number, points: Coast, halfWidth = 0, halfHeight = 0): boolean {
  const bounds = coastBounds.get(points)
  return !!bounds && (x + halfWidth < bounds.left || x - halfWidth > bounds.right ||
    y + halfHeight < bounds.top || y - halfHeight > bounds.bottom)
}

export function pointInCoast(x: number, y: number, points: Coast): boolean {
  if (outsideCoastBounds(x, y, points)) return false
  let inside = false
  for (const span of coastSections(points)) {
    if (y < span.top || y >= span.bottom || x >= span.right) continue
    for (let i = span.start, j = (i || points.length) - 1; i < span.end; j = i++) {
      const a = points[j]!, b = points[i]!
      if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside
    }
  }
  return inside
}
