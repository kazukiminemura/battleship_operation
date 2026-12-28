// Ship-local X toward the bow, Z to starboard. All lengths share the kit's units.
export interface DeckBox {
  x: number; z: number; halfX: number; halfZ: number; bottom: number; top: number
  housing?: boolean
  parts?: DeckBox[]
  /** Optional precise plating, packed as three local XYZ vertices per face. */
  faces?: number[]
}
interface BarrelGeometry {
  height: number; forward: number; length: number; offsets: number[]
}

export interface Turret {
  slot: number
  index: number
  visual: number
  x: number
  z: number
  home: number
  yaw: number
  pitch?: number
  barrel?: BarrelGeometry
  /** Display kit, relative to the pitch axis. Never used for clearance or damage. */
  apertures?: BarrelGeometry & { rise: number }
  boxes: DeckBox[]
  obstacles: DeckBox[]
  radius: number
}

interface OrientedBox extends DeckBox { c: number; s: number }

function pose(t: Turret, box: DeckBox, yaw: number): OrientedBox {
  const c = Math.cos(yaw - t.home), s = Math.sin(yaw - t.home)
  const dx = box.x - t.x, dz = box.z - t.z
  return { ...box, x: t.x + dx * c + dz * s, z: t.z - dx * s + dz * c, c, s }
}

export function turretHousing(t: Turret) {
  const housing = t.boxes.find(box => box.housing)
  return housing && pose(t, housing, t.yaw)
}

// Separating axes of both oriented rectangles. Padding encloses the swept motion.
function overlaps(a: OrientedBox, b: OrientedBox, padding: number): boolean {
  if (a.top <= b.bottom + 1e-7 || b.top <= a.bottom + 1e-7) return false
  const x = a.x - b.x, z = a.z - b.z
  const c = Math.abs(a.c * b.c + a.s * b.s), s = Math.abs(a.c * b.s - a.s * b.c)
  return Math.abs(x * a.c - z * a.s) < a.halfX + c * b.halfX + s * b.halfZ + padding &&
    Math.abs(x * a.s + z * a.c) < a.halfZ + s * b.halfX + c * b.halfZ + padding &&
    Math.abs(x * b.c - z * b.s) < b.halfX + c * a.halfX + s * a.halfZ + padding &&
    Math.abs(x * b.s + z * b.c) < b.halfZ + s * a.halfX + c * a.halfZ + padding
}

export function reach(t: Pick<Turret, 'x' | 'z'>, box: DeckBox): number {
  return Math.hypot(Math.abs(box.x - t.x) + box.halfX, Math.abs(box.z - t.z) + box.halfZ)
}

// For any point on the mount, distance from its mid-step pose is bounded
// by radius * half-angle. Subdivide only uncertain intervals, in time order.
export function safeYaw(t: Turret, end: number, others: readonly Turret[]): number {
  const blockers: OrientedBox[] = t.obstacles.map(box => ({ ...box, c: 1, s: 0 }))
  for (const other of others) {
    if (other.visual === t.visual || (other.x - t.x) ** 2 + (other.z - t.z) ** 2 > (other.radius + t.radius) ** 2) continue
    for (const box of other.boxes) blockers.push(pose(other, box, other.yaw))
  }
  if (blockers.length === 0) return end
  function sweep(start: number, finish: number): number {
    const mid = (start + finish) / 2
    for (const box of t.boxes) {
      const atMid = pose(t, box, mid)
      const travel = reach(t, box) * Math.abs(mid - start)
      if (!blockers.some(other => overlaps(atMid, other, travel))) continue
      if (Math.abs(finish - start) < .0001) return start
      const first = sweep(start, mid)
      return first === mid ? sweep(mid, finish) : first
    }
    return finish
  }
  return sweep(t.yaw, end)
}
