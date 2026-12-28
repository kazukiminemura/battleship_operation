// The top-down worker and the chase terrain sample the same seaward slopes.
// Coordinates use chart units, +Y north. Neither surface feeds the collision map.
export function hash(x: number, y: number) {
  const h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263)
  return (Math.imul(h ^ (h >>> 13), 1274126177) >>> 0) / 4294967296
}

export function smooth(x: number, low: number, high: number) {
  const u = Math.min(1, Math.max(0, (x - low) / (high - low)))
  return u * u * (3 - 2 * u)
}

export function noise(x: number, y: number, repeat = 0) {
  const i = Math.floor(x), j = Math.floor(y)
  const u = smooth(x - i, 0, 1), v = smooth(y - j, 0, 1)
  const k = repeat ? (i + 1) % repeat : i + 1
  const l = repeat ? (j + 1) % repeat : j + 1
  const a = hash(i, j) * (1 - u) + hash(k, j) * u
  const b = hash(i, l) * (1 - u) + hash(k, l) * u
  return a * (1 - v) + b * v
}

export const inlandLimit = 3300

export function bluffAt(x: number, y: number) {
  return smooth(noise(x / 645, y / 575) + .26 * (noise(x / 223, y / 209) - .5), .49, .8)
}

export function reliefHeight(x: number, y: number, distance: number, bluff: number) {
  if (distance < .001) return 0
  // Low beaches and wave-cut headlands grade into incised inland ridges.
  const warp = noise(x / 1270, y / 1270) * 1850
  const ridge = 1 - Math.abs(2 * noise((x + warp) / 2550, (y - warp) / 2900) - 1)
  const fold = noise(x / 590, y / 530)
  const slope = .067 + .062 * bluff + smooth(distance, 170, 1350) *
    (.22 * ridge ** 3 + .09 * fold + .078 * noise(x / 287, y / 252))
  return distance * slope + bluff * 92 * smooth(distance, 23, 138)
}

// Lookup is bounded by the height saturation distance. Long coastlines have
// hundreds of edges, most of which cannot affect the current strip of land.
export function distanceToCoast(outline: readonly { x: number; y: number }[]) {
  const edges = outline.map((a, i) => {
    const b = outline[(i + 1) % outline.length]!
    const dx = b.x - a.x, dy = b.y - a.y
    return {
      x: a.x, y: a.y, dx, dy, inv: 1 / Math.max(.001, dx * dx + dy * dy),
      minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x),
      minY: Math.min(a.y, b.y), maxY: Math.max(a.y, b.y),
    }
  })
  const bands = new Map<number, typeof edges>()
  const strip = 600
  let previous = Infinity
  let local = edges
  return (x: number, y: number) => {
    const row = Math.floor(y / strip)
    if (row !== previous) {
      const low = row * strip - inlandLimit, high = (row + 1) * strip + inlandLimit
      local = bands.get(row) ?? edges.filter(edge => edge.maxY >= low && edge.minY <= high)
      bands.set(row, local)
      previous = row
    }
    let nearest = inlandLimit ** 2
    for (const e of local) {
      const gap = x < e.minX ? e.minX - x : x - e.maxX
      if (gap > 0 && gap * gap >= nearest) continue
      const vx = x - e.x, vy = y - e.y
      const t = Math.max(0, Math.min(1, (vx * e.dx + vy * e.dy) * e.inv))
      const a = vx - e.dx * t, b = vy - e.dy * t
      nearest = Math.min(nearest, a * a + b * b)
    }
    return Math.sqrt(nearest)
  }
}
