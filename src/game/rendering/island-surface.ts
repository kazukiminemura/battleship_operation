import { bluffAt, distanceToCoast, hash, noise, reliefHeight, smooth } from './coastal-relief'
import type { MapObstacle } from '../simulation/types'

type Point = { x: number; y: number }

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
  const bluffs = new Float32Array(size * size)
  const distanceAt = distanceToCoast(coast)
  const edges = coast.map((a, i) => {
    const b = coast[(i + 1) % coast.length]!
    const dx = b.x - a.x, dy = b.y - a.y
    return { a, b, dx, dy }
  })
  for (let py = 0; py < size; py++) {
    const y = minY + (py + 0.5) * spanY / size
    // A scanline can cross many inlets. Compute its land intervals just once.
    const crossings: number[] = []
    for (const edge of edges) {
      const { a, b, dx, dy } = edge
      if ((a.y > y) !== (b.y > y)) crossings.push(dx * (y - a.y) / dy + a.x)
    }
    crossings.sort((a, b) => a - b)
    let next = 0
    for (let px = 0; px < size; px++) {
      const x = minX + (px + 0.5) * spanX / size
      while (next < crossings.length && crossings[next]! <= x) next++
      if (next % 2 === 0) continue
      const i = py * size + px
      depths[i] = distanceAt(x, y)
      bluffs[i] = bluffAt(x, -y)
      heights[i] = reliefHeight(x, -y, depths[i]!, bluffs[i]!)
    }
  }
  const pixels = new Uint8ClampedArray(size * size * 4)
  for (let py = 1; py < size - 1; py++) for (let px = 1; px < size - 1; px++) {
    const i = py * size + px
    if (depths[i]! < 0) continue
    const x = minX + (px + .5) * spanX / size, y = minY + (py + .5) * spanY / size
    const dx = (heights[i + 1]! - heights[i - 1]!) / (2 * spanX / size)
    const dy = (heights[i + size]! - heights[i - size]!) / (2 * spanY / size)
    const steep = Math.sqrt(dx * dx + dy * dy)
    const light = Math.max(.38, Math.min(1.34, (.91 - dx * .78 - dy * .7) / Math.sqrt(1 + steep * steep)))
    const altitude = heights[i]!, depth = depths[i]!, bluff = bluffs[i]!
    const grain = 20 * (hash(px, py) - .5)
    const cover = noise(x / 265, -y / 248) + .38 * (noise(x / 74, -y / 89) - .5)
    const forest = smooth(cover, .19, .68)
    const beach = 1 - smooth(depth + 47 * bluff, 21, 90)
    const rock = Math.max(smooth(steep, .43, .91), smooth(altitude, 510, 870), bluff * (1 - smooth(depth, 67, 210)))
    const soil = (1 - beach) * (1 - rock)
    const sand = beach * (1 - rock)
    pixels[i * 4] = ((121 - forest * 79) * soil + 122 * rock + 181 * sand) * light + grain
    pixels[i * 4 + 1] = ((128 - forest * 55) * soil + 116 * rock + 163 * sand) * light + grain
    pixels[i * 4 + 2] = ((74 - forest * 27) * soil + 101 * rock + 113 * sand) * light + grain
    pixels[i * 4 + 3] = 255
  }
  return { pixels, size, minX, minY, spanX, spanY }
}
