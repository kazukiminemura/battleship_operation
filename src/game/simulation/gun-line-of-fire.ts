import { DESIGN_CELL_METERS } from '../data/gun-mount-geometry'
import { combatModelScale, MODEL_UNITS_PER_METRE, weaponMountDimensions } from '../data/ship-dimensions'
import { turretHousing } from './turret-clearance'
import type { ShipEntity, Vec3 } from './types'

/** Test the aim segment before dispersion, independently of the gun's traverse radius. */
export function blockedByGun(ship: ShipEntity, slot: number, index: number, target: Vec3): boolean {
  const scale = combatModelScale(ship.templateId)
  const dim = weaponMountDimensions(ship.templateId)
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
  if (forward === 0) return false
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
  if (other.height < source.height || (other.x - source.x) * forward <= 0) return false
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
