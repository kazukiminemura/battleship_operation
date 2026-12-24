import type { MapObstacle } from '../simulation/types'

type Point = { x: number; y: number }

// Heights saturate here and beaches end much sooner. More distant edges
// cannot affect any pixel's shading.
const RELIEF_DISTANCE = 90

function noise(x: number, y: number): number {
  const hash = (a: number, b: number): number => {
    const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
    return n - Math.floor(n)
  }
  const ix = Math.floor(x), iy = Math.floor(y)
  const fx = x - ix, fy = y - iy
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy)
  return (hash(ix, iy) * (1 - u) + hash(ix + 1, iy) * u) * (1 - v) +
    (hash(ix, iy + 1) * (1 - u) + hash(ix + 1, iy + 1) * u) * v
}

export function islandCoast(obstacle: MapObstacle): Point[] {
  return obstacle.points && obstacle.points.length >= 3 ? obstacle.points :
    Array.from({ length: 72 }, (_, i) => ({
      x: obstacle.x + Math.cos(i * Math.PI / 36) * obstacle.rx,
      y: obstacle.y + Math.sin(i * Math.PI / 36) * obstacle.ry,
    }))
}

/** Bake world-anchored relief and surface detail once, without changing collision geometry. */
export function createIslandSurface(obstacle: MapObstacle, size = 256) {
  const coast = islandCoast(obstacle)
  const minX = Math.min(...coast.map(p => p.x)) - 2
  const minY = Math.min(...coast.map(p => p.y)) - 2
  const spanX = Math.max(...coast.map(p => p.x)) - minX + 2
  const spanY = Math.max(...coast.map(p => p.y)) - minY + 2
  const heights = new Float32Array(size * size)
  const depths = new Float32Array(size * size).fill(-1)
  const edges = coast.map((a, i) => {
    const b = coast[(i + 1) % coast.length]!
    const dx = b.x - a.x, dy = b.y - a.y
    return { a, b, dx, dy, lengthSquared: Math.max(1, dx * dx + dy * dy) }
  })
  for (let py = 0; py < size; py++) {
    const y = minY + (py + 0.5) * spanY / size
    // A scanline can cross many inlets. Compute its land intervals just once.
    const crossings: number[] = []
    const nearby: typeof edges = []
    for (const edge of edges) {
      const { a, b, dx, dy } = edge
      if ((a.y > y) !== (b.y > y)) crossings.push(dx * (y - a.y) / dy + a.x)
      if (y >= Math.min(a.y, b.y) - RELIEF_DISTANCE && y <= Math.max(a.y, b.y) + RELIEF_DISTANCE) nearby.push(edge)
    }
    crossings.sort((a, b) => a - b)
    let next = 0
    for (let px = 0; px < size; px++) {
      const x = minX + (px + 0.5) * spanX / size
      while (next < crossings.length && crossings[next]! <= x) next++
      if (next % 2 === 0) continue
      let distance = RELIEF_DISTANCE
      for (const { a, b, dx, dy, lengthSquared } of nearby) {
        if (x < Math.min(a.x, b.x) - distance || x > Math.max(a.x, b.x) + distance) continue
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / lengthSquared))
        distance = Math.min(distance, Math.hypot(x - a.x - t * dx, y - a.y - t * dy))
      }
      const i = py * size + px
      depths[i] = distance
      const broad = noise(x / 190, y / 190)
      const ridge = 1 - Math.abs(noise(x / 90 + 23, y / 90) * 2 - 1)
      heights[i] = distance / RELIEF_DISTANCE * (12 + broad * 95 + ridge * 28 + noise(x / 32, y / 32) * 7)
    }
  }
  const pixels = new Uint8ClampedArray(size * size * 4)
  for (let py = 1; py < size - 1; py++) for (let px = 1; px < size - 1; px++) {
    const i = py * size + px
    if (depths[i]! < 0) continue
    const x = minX + px * spanX / size, y = minY + py * spanY / size
    const dx = (heights[i + 1]! - heights[i - 1]!) / (2 * spanX / size)
    const dy = (heights[i + size]! - heights[i - size]!) / (2 * spanY / size)
    const light = Math.max(0.30, Math.min(1.15, (0.85 - dx * 0.65 - dy * 0.45) / Math.sqrt(1 + dx * dx + dy * dy)))
    const grain = noise(x / 7, y / 7)
    const forest = noise(x / 40, y / 40)
    const beach = depths[i]! < 6 + noise(x / 60, y / 60) * 12
    const rock = !beach && (Math.hypot(dx, dy) > 0.85 || heights[i]! > 109)
    const color = beach ? [147, 139, 110] : rock ? [106, 110, 99] : [46 + forest * 24, 65 + forest * 25, 40 + forest * 16]
    for (let c = 0; c < 3; c++) pixels[i * 4 + c] = color[c]! * light + (grain - 0.5) * 22
    pixels[i * 4 + 3] = 255
  }
  return { pixels, size, minX, minY, spanX, spanY }
}
