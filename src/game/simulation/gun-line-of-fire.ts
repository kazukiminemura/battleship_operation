import { DESIGN_CELL_METERS } from '../data/gun-mount-geometry'
import { combatModelScale, MODEL_UNITS_PER_METRE, weaponMountDimensions } from '../data/ship-dimensions'
import { turretHousing, type DeckBox } from './turret-clearance'
import type { ShipEntity, Vec3 } from './types'

// Clip the three-dimensional shot segment against the ship's fixed fittings.
// Traverse obstacles alone omit the bridge when it is beyond the barrel tip.
export function blockedByStructure(ship: ShipEntity, origin: Vec3, target: Vec3): boolean {
  const boxes = ship.traverse?.structures
  if (!boxes?.length) return false
  const scale = combatModelScale(ship.templateId, ship.superweaponScale)
  const c = Math.cos(ship.angle) / scale, s = Math.sin(ship.angle) / scale
  const x = (origin.x - ship.pos.x) * c + (origin.y - ship.pos.y) * s
  const z = (origin.y - ship.pos.y) * c - (origin.x - ship.pos.x) * s
  const y = (origin.z - ship.pos.z) / scale
  const dx = (target.x - origin.x) * c + (target.y - origin.y) * s
  const dz = (target.y - origin.y) * c - (target.x - origin.x) * s
  const dy = (target.z - origin.z) / scale
  return intersects(boxes, x, y, z, dx, dy, dz, true)
}

// Measured superstructure sections are immutable and shared between ticks.
// Some contain over a thousand small fittings. Group them by height and
// athwartship position, retaining every original box for the final test.
const detailGroups = new WeakMap<DeckBox[], DeckBox[]>()

function groupDetails(parts: DeckBox[]) {
  if (parts.length < 64) return parts
  const known = detailGroups.get(parts)
  if (known) return known
  const bins = new Map<number, DeckBox[]>()
  for (const b of parts) {
    const key = Math.floor(b.z * 4) + 256 * Math.floor((b.bottom + b.top) * 2)
    const bin = bins.get(key)
    if (bin) bin.push(b)
    else bins.set(key, [b])
  }
  const groups = Array.from(bins.values(), bin => {
    let left = Infinity, back = Infinity, bottom = Infinity
    let right = -Infinity, front = -Infinity, top = -Infinity
    for (const b of bin) {
      left = Math.min(left, b.x - b.halfX)
      right = Math.max(right, b.x + b.halfX)
      back = Math.min(back, b.z - b.halfZ)
      front = Math.max(front, b.z + b.halfZ)
      bottom = Math.min(bottom, b.bottom)
      top = Math.max(top, b.top)
    }
    // Pad only this broad phase, including near-parallel grazing rays.
    return { x: (left + right) / 2, z: (back + front) / 2,
      halfX: (right - left) / 2 + 1e-8, halfZ: (front - back) / 2 + 1e-8,
      bottom: bottom - 1e-8, top: top + 1e-8, parts: bin }
  })
  detailGroups.set(parts, groups)
  return groups
}

function intersects(boxes: DeckBox[], x: number, y: number, z: number, dx: number, dy: number, dz: number, sections = false): boolean {
  for (const b of boxes) {
    if (dy >= 0 && y > b.top || dy <= 0 && y < b.bottom) continue
    let start = 0, end = 1
    if (Math.abs(dx) < 1e-10) {
      if (Math.abs(x - b.x) > b.halfX) continue
    } else {
      const center = (b.x - x) / dx, span = b.halfX / Math.abs(dx)
      start = Math.max(start, center - span)
      end = Math.min(end, center + span)
      if (start > end) continue
    }
    if (Math.abs(dz) < 1e-10) {
      if (Math.abs(z - b.z) > b.halfZ) continue
    } else {
      const center = (b.z - z) / dz, span = b.halfZ / Math.abs(dz)
      start = Math.max(start, center - span)
      end = Math.min(end, center + span)
      if (start > end) continue
    }
    const a = y + start * dy, h = y + end * dy
    if (Math.min(a, h) > b.top || Math.max(a, h) < b.bottom) continue
    if (b.faces && !hitsPlating(b.faces, x, y, z, dx, dy, dz)) continue
    if (!b.parts || intersects(sections ? groupDetails(b.parts) : b.parts, x, y, z, dx, dy, dz)) return true
  }
  return false
}

// A box around sloped armour can cover a clear line beside the plate.
// Only cells touched by the segment need the double-sided triangle test.
function hitsPlating(faces: number[], x: number, y: number, z: number, dx: number, dy: number, dz: number) {
  for (let i = 0; i < faces.length; i += 9) {
    const ax = faces[i]!, ay = faces[i + 1]!, az = faces[i + 2]!
    const ux = faces[i + 3]! - ax, uy = faces[i + 4]! - ay, uz = faces[i + 5]! - az
    const vx = faces[i + 6]! - ax, vy = faces[i + 7]! - ay, vz = faces[i + 8]! - az
    const px = dy * vz - dz * vy, py = dz * vx - dx * vz, pz = dx * vy - dy * vx
    const det = ux * px + uy * py + uz * pz
    if (Math.abs(det) < 1e-12) continue
    const tx = x - ax, ty = y - ay, tz = z - az
    const u = (tx * px + ty * py + tz * pz) / det
    if (u < 0 || u > 1) continue
    const qx = ty * uz - tz * uy, qy = tz * ux - tx * uz, qz = tx * uy - ty * ux
    const v = (dx * qx + dy * qy + dz * qz) / det
    if (v < 0 || u + v > 1) continue
    const t = (vx * qx + vy * qy + vz * qz) / det
    if (t >= 0 && t <= 1) return true
  }
  return false
}

/** Test the aim segment before dispersion, independently of the gun's traverse radius. */
export function blockedByGun(ship: ShipEntity, slot: number, index: number, target: Vec3): boolean {
  const scale = combatModelScale(ship.templateId, ship.superweaponScale)
  const dim = weaponMountDimensions(ship.templateId, ship.superweaponScale)
  // Use the same local axes as turretPivot. Headless battles only have mount coordinates.
  function position(slot: number, index: number) {
    const weapon = ship.weapons[slot]!
    const entry = weapon.mounts?.[index] ?? weapon
    const turret = ship.traverse?.mounts.find(t => t.slot === slot && t.index === index)
    const height = entry.mountHeight ?? weapon.mountHeight ?? 0
    if (turret) return { x: turret.x, z: turret.z, height, turret }
    if (!entry.mount) return
    return { x: -entry.mount.y * dim.l * .42 / scale, z: entry.mount.x * dim.w * .30 / scale, height }
  }

  const source = position(slot, index)
  if (!source) return false
  const c = Math.cos(ship.angle), s = Math.sin(ship.angle)
  const dx = (target.x - ship.pos.x) / scale, dy = (target.y - ship.pos.y) / scale
  const forward = dx * c + dy * s - source.x
  const lateral = dy * c - dx * s - source.z
  for (const [otherSlot, weapon] of ship.weapons.entries()) {
    if (weapon.type !== 'gun' && weapon.type !== 'secondary') continue
    for (let i = 0; i < (weapon.mounts?.length || 1); i++) {
      if (otherSlot === slot && i === index) continue
      const other = position(otherSlot, i)
      if (!other) continue
      const box = other.turret && turretHousing(other.turret)
      if (gunBlocksShot(source, other, forward, lateral, box)) return true
    }
  }
  return false
}

interface GunPivot { x: number; z: number; height: number }
interface Housing { x: number; z: number; halfX: number; halfZ: number; c: number; s: number }

/** All horizontal distances must share the same scale within each axis. */
export function gunBlocksShot(source: GunPivot, other: GunPivot, forward: number, lateral: number, box?: Housing) {
  if (other.height < source.height || (other.x - source.x) * forward + (other.z - source.z) * lateral <= 0) return false
  // Without a measured model the pivot occupies one design cell.
  const halfCell = DESIGN_CELL_METERS * MODEL_UNITS_PER_METRE / 2
  const hx = box?.halfX ?? halfCell, hz = box?.halfZ ?? halfCell
  const cos = box?.c ?? 1, sin = box?.s ?? 0
  const x = (box?.x ?? other.x) - source.x, z = (box?.z ?? other.z) - source.z
  // Separating axes: both housing edges and the normal of the shot segment.
  const u = forward * cos - lateral * sin, v = forward * sin + lateral * cos
  if (Math.abs(x * cos - z * sin - u / 2) > hx + Math.abs(u) / 2) return false
  if (Math.abs(x * sin + z * cos - v / 2) > hz + Math.abs(v) / 2) return false
  return Math.abs(x * lateral - z * forward) <= hx * Math.abs(v) + hz * Math.abs(u)
}
