import { coastSections, outsideCoastBounds, pointInCoast } from '../data/coastlines'
import { shipContactDimensions } from './ship-contact'
import type { MapObstacle, ShipEntity, Vec3 } from './types'

// A small waterline clearance, independent of zoom and camera tilt.
const CLEARANCE = 3

// Conservative bound for checking a group of samples against the same coast.
export function nearCoast(x: number, y: number, reach: number, islands: readonly MapObstacle[]): boolean {
  // Allow for clearance on both hull axes even after the helm turns.
  const radius = reach + 2 * CLEARANCE
  for (const land of islands) {
    if (land.points && land.points.length >= 3) {
      if (!outsideCoastBounds(x, y, land.points, radius, radius)) return true
    } else if (Math.abs(x - land.x) <= radius + Math.abs(land.rx) && Math.abs(y - land.y) <= radius + Math.abs(land.ry)) {
      return true
    }
  }
  return false
}

export function hullTouchesLand(ship: ShipEntity, x: number, y: number, islands: readonly MapObstacle[]): boolean {
  if (!islands.length) return false
  const { length, beam } = shipContactDimensions(ship)
  return touchesCoast(x, y, ship.angle, length / 2 + CLEARANCE, beam / 2 + CLEARANCE, islands)
}

// The swept area of a hull moving along its axis is one longer rectangle.
// A negative distance checks the stern when backing away from shore.
export function courseBlocked(ship: ShipEntity, angle: number, distance: number, islands: readonly MapObstacle[]): boolean {
  const { length, beam } = shipContactDimensions(ship)
  return touchesCoast(
    ship.pos.x + Math.cos(angle) * distance / 2, ship.pos.y + Math.sin(angle) * distance / 2, angle,
    (length + Math.abs(distance)) / 2 + CLEARANCE, beam / 2 + CLEARANCE, islands,
  )
}

function touchesCoast(x: number, y: number, angle: number, l: number, w: number, islands: readonly MapObstacle[]) {
  const c = Math.cos(angle), s = Math.sin(angle)
  const halfX = Math.abs(c) * l + Math.abs(s) * w
  const halfY = Math.abs(s) * l + Math.abs(c) * w
  for (const land of islands) {
    const points = land.points
    if (!points || points.length < 3) {
      if (Math.abs(x - land.x) > halfX + land.rx || Math.abs(y - land.y) > halfY + land.ry) continue
      if (ellipseContact(land, x, y, c, s, l, w)) return true
      continue
    }
    if (outsideCoastBounds(x, y, points, halfX, halfY)) continue
    if (pointInCoast(x, y, points)) return true
    // Test each coastline segment against the oriented hull. A narrow cape
    // can cross the side without containing any corner or the centre.
    for (const span of coastSections(points)) {
      if (x + halfX < span.left || x - halfX > span.right || y + halfY < span.top || y - halfY > span.bottom) continue
      for (let i = span.start, j = (i || points.length) - 1; i < span.end; j = i++) {
        const a = points[j]!, b = points[i]!
        if (Math.min(a.x, b.x) > x + halfX || Math.max(a.x, b.x) < x - halfX ||
            Math.min(a.y, b.y) > y + halfY || Math.max(a.y, b.y) < y - halfY) continue
        const ax = (a.x - x) * c + (a.y - y) * s, ay = (a.y - y) * c - (a.x - x) * s
        const bx = (b.x - x) * c + (b.y - y) * s, by = (b.y - y) * c - (b.x - x) * s
        if (Math.min(ax, bx) > l || Math.max(ax, bx) < -l || Math.min(ay, by) > w || Math.max(ay, by) < -w) continue
        // The remaining separating axis is perpendicular to the coastline.
        if (Math.abs(ax * by - ay * bx) <= l * Math.abs(by - ay) + w * Math.abs(bx - ax)) return true
      }
    }
  }
  return false
}

function ellipseContact(land: MapObstacle, x: number, y: number, c: number, s: number, l: number, w: number) {
  const dx = x - land.x, dy = y - land.y
  if (Math.abs(dx * c + dy * s) <= l && Math.abs(dy * c - dx * s) <= w) return true
  // Scale the ellipse to a unit circle and find the closest point on each edge.
  for (const sign of [-1, 1]) {
    if (edgeHitsCircle((dx + sign * l * c) / land.rx, (dy + sign * l * s) / land.ry, -w * s / land.rx, w * c / land.ry) ||
        edgeHitsCircle((dx - sign * w * s) / land.rx, (dy + sign * w * c) / land.ry, l * c / land.rx, l * s / land.ry)) return true
  }
  return false
}

function edgeHitsCircle(x: number, y: number, dx: number, dy: number) {
  const t = Math.max(-1, Math.min(1, -(x * dx + y * dy) / (dx * dx + dy * dy)))
  return (x + t * dx) ** 2 + (y + t * dy) ** 2 <= 1
}

// Used only if the current pose is invalid (spawn, rotation, or an old state).
// Search all coasts together so clearing one bank cannot ground the other side.
export function clearShore(ship: ShipEntity, islands: readonly MapObstacle[], worldSize: number) {
  const { x, y } = ship.pos
  if (!hullTouchesLand(ship, x, y, islands)) return ship.pos
  for (let radius = 1; radius <= worldSize * 2; radius *= 2) {
    let best = Infinity, safe = ship.pos
    for (let i = 0; i < 16; i++) {
      const dx = Math.cos(i * Math.PI / 8), dy = Math.sin(i * Math.PI / 8)
      let lo = 0, hi = Math.min(radius, best)
      const px = x + dx * hi, py = y + dy * hi
      if (px < 0 || py < 0 || px > worldSize || py > worldSize || hullTouchesLand(ship, px, py, islands)) continue
      while (hi - lo > .1) {
        const mid = (lo + hi) / 2
        if (hullTouchesLand(ship, x + dx * mid, y + dy * mid, islands)) lo = mid
        else hi = mid
      }
      if (hi < best) {
        best = hi
        safe = { x: x + dx * hi, y: y + dy * hi, z: 0 }
      }
    }
    if (best < Infinity) return safe
  }
  return ship.pos
}

// Sweep the entire tick, including narrow piers between two water samples.
export function firstShoreImpact(from: Vec3, to: Vec3, islands: readonly MapObstacle[]): Vec3 | undefined {
  const first = shoreFraction(from, to, islands, false)
  if (first === Infinity) return
  // Keep the splash just on the water side of the contact.
  const t = Math.max(0, first - 1e-6)
  return { x: from.x + t * (to.x - from.x), y: from.y + t * (to.y - from.y), z: 0 }
}

// A route is blocked by any crossing. Only projectiles and drills need to
// continue through the remaining coastline looking for the closest point.
export function crossesShore(from: Vec3, to: Vec3, islands: readonly MapObstacle[]): boolean {
  return shoreFraction(from, to, islands, true) !== Infinity
}

function shoreFraction(from: Vec3, to: Vec3, islands: readonly MapObstacle[], anyCrossing: boolean): number {
  const dx = to.x - from.x, dy = to.y - from.y
  const left = Math.min(from.x, to.x), right = Math.max(from.x, to.x)
  const top = Math.min(from.y, to.y), bottom = Math.max(from.y, to.y)
  let first = Infinity
  for (const land of islands) {
    const points = land.points
    if (!points || points.length < 3) {
      const x = (from.x - land.x) / land.rx, y = (from.y - land.y) / land.ry
      const u = dx / land.rx, v = dy / land.ry
      const a = u * u + v * v, b = x * u + y * v, c = x * x + y * y - 1
      if (c < 0) return 0
      const disc = b * b - a * c
      if (disc >= 0 && a > 0) {
        const t = (-b - Math.sqrt(disc)) / a
        if (t >= 0 && t <= 1) {
          if (anyCrossing) return t
          first = Math.min(first, t)
        }
      }
      continue
    }
    if (outsideCoastBounds(from.x + dx / 2, from.y + dy / 2, points, Math.abs(dx) / 2, Math.abs(dy) / 2)) continue
    if (pointInCoast(from.x, from.y, points)) return 0
    for (const span of coastSections(points)) {
      if (right < span.left || left > span.right || bottom < span.top || top > span.bottom) continue
      // Also separate along the segment normal. A long diagonal otherwise
      // visits all the islands inside its bounding rectangle.
      const offset = (span.left + span.right - 2 * from.x) * dy - (span.top + span.bottom - 2 * from.y) * dx
      const extent = (span.right - span.left) * Math.abs(dy) + (span.bottom - span.top) * Math.abs(dx)
      if (Math.abs(offset) > extent + 1) continue
      for (let i = span.start, j = (i || points.length) - 1; i < span.end; j = i++) {
        const a = points[j]!, b = points[i]!
        const ex = b.x - a.x, ey = b.y - a.y
        const cross = dx * ey - dy * ex
        if (cross === 0) continue
        const x = a.x - from.x, y = a.y - from.y
        const t = (x * ey - y * ex) / cross
        if (t < 0 || t > 1 || t >= first) continue
        const u = (x * dy - y * dx) / cross
        if (u >= 0 && u <= 1) {
          if (anyCrossing) return t
          first = t
        }
      }
    }
  }
  return first
}
