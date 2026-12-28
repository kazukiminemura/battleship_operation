import { WAVE_RADIUS } from '../data/extended-weapons'
import { airfieldAxes, pavementRects } from '../data/airfield'
import { fuelTank, shedHalfDepth, shedHalfWidth, tankRadius, warehouse } from '../data/port'
import { isInterceptableProjectile, projectileInterceptRadius } from './interception'
import { shipContactDimensions } from './ship-contact'
import type { BuildingEntity, CombatState, Entity, ProjectileEntity, ShipEntity, Vec3 } from './types'
import type { WeaponStrategy } from './weapon-strategies'

// Clip a finite segment in local coordinates. Infinity means the segment misses.
function boxEntry(x: number, y: number, dx: number, dy: number, halfX: number, halfY: number, radius = 0): number {
  let near = 0, far = 1
  for (const [p, v, half] of [[x, dx, halfX + radius], [y, dy, halfY + radius]] as const) {
    if (Math.abs(v) < 1e-9) {
      if (Math.abs(p) > half + 1e-9) return Infinity
      continue
    }
    const a = (-half - p) / v, b = (half - p) / v
    near = Math.max(near, Math.min(a, b))
    far = Math.min(far, Math.max(a, b))
    if (near > far + 1e-9) return Infinity
  }
  const t = Math.min(near, 1)
  if (!radius) return t
  // A swept disk clips a rounded corner later than the expanded rectangle.
  const u = x + t * dx, v = y + t * dy
  if (Math.abs(u) <= halfX || Math.abs(v) <= halfY) return t
  return circleEntry(x - Math.sign(u) * halfX, y - Math.sign(v) * halfY, dx, dy, radius)
}

function circleEntry(x: number, y: number, dx: number, dy: number, r: number) {
  const c = x * x + y * y - r * r
  if (c <= 0) return 0
  const a = dx * dx + dy * dy, b = x * dx + y * dy
  const discriminant = b * b - a * c
  if (a === 0 || b >= 0 || discriminant < 0) return Infinity
  const t = (-b - Math.sqrt(discriminant)) / a
  return t <= 1 ? t : Infinity
}

export function hullEntry(ship: ShipEntity, from: Vec3, to: Vec3, radius = 0) {
  const { length, beam } = shipContactDimensions(ship)
  const c = Math.cos(ship.angle), s = Math.sin(ship.angle)
  const x = from.x - ship.pos.x, y = from.y - ship.pos.y
  const dx = to.x - from.x, dy = to.y - from.y
  return boxEntry(x * c + y * s, y * c - x * s, dx * c + dy * s, dy * c - dx * s, length / 2, beam / 2, radius)
}

function buildingEntry(target: BuildingEntity, x: number, y: number, dx: number, dy: number, radius: number) {
  if (target.templateId.includes('airfield')) {
    const [u, v] = airfieldAxes(target, x, y)
    const [du, dv] = airfieldAxes(target, dx, dy)
    let first = Infinity
    for (const rect of pavementRects) {
      first = Math.min(first, boxEntry(u - rect.x, v - rect.y, du, dv, rect.halfX, rect.halfY, radius))
    }
    return first
  }
  if (target.templateId === warehouse) return boxEntry(x, y, dx, dy, shedHalfWidth, shedHalfDepth, radius)
  return circleEntry(x, y, dx, dy, radius + (target.templateId === fuelTank ? tankRadius : target.radius))
}

// Each live surface target contributes one entry point, even where several
// sections of its geometry intersect the same ray.
export function waveContacts(from: Vec3, to: Vec3, owner: ShipEntity, entities: Map<string, Entity>,
  state: CombatState, strategy: WeaponStrategy, weaponId: string) {
  const dx = to.x - from.x, dy = to.y - from.y
  const hits: { target: ShipEntity | BuildingEntity; t: number; point: Vec3 }[] = []
  for (const target of entities.values()) {
    if ((target.kind !== 'ship' && target.kind !== 'building') || target.destroyed ||
      target.team === owner.team || target.team === 'neutral') continue
    const t = target.kind === 'ship'
      ? strategy.canDamageShip(target, weaponId, state) ? hullEntry(target, from, to, WAVE_RADIUS) : Infinity
      : strategy.canTargetBuilding(target) ? buildingEntry(target, from.x - target.pos.x, from.y - target.pos.y, dx, dy, WAVE_RADIUS) : Infinity
    if (t <= 1) hits.push({ target, t, point: { x: from.x + dx * t, y: from.y + dy * t, z: 0 } })
  }
  return hits.sort((a, b) => a.t - b.t || (a.target.id < b.target.id ? -1 : 1))
}

export function firstEnergyContact(from: Vec3, shot: ProjectileEntity, team: ShipEntity['team'] | undefined,
  entities: Map<string, Entity>, state: CombatState, strategy: WeaponStrategy, aaRadius: number, aaFactor: number, radius: number) {
  const dx = shot.pos.x - from.x, dy = shot.pos.y - from.y
  let nearest = Infinity
  let id: string | undefined
  for (const target of entities.values()) {
    if (target.kind === 'objective' || target.destroyed || target.id === shot.ownerId) continue
    if ('team' in target && (target.team === team || target.team === 'neutral')) continue
    const x = from.x - target.pos.x, y = from.y - target.pos.y
    let t = Infinity
    if (target.kind === 'ship' && !shot.aircraftOnly && strategy.canDamageShip(target, shot.weaponId, state)) {
      t = hullEntry(target, from, shot.pos, radius)
    } else if (target.kind === 'building' && !shot.aircraftOnly && strategy.canTargetBuilding(target)) {
      t = buildingEntry(target, x, y, dx, dy, radius)
    } else if (shot.weaponType === 'aa') {
      if (target.kind === 'aircraft') {
        if (shot.aircraftOnly && Math.abs(shot.pos.z - target.pos.z) > 22) continue
        t = circleEntry(x, y, dx, dy, (aaRadius + 22) * aaFactor)
      } else if (!shot.aircraftOnly && target.kind === 'projectile' && isInterceptableProjectile(target)) {
        const owner = entities.get(target.ownerId)
        if (owner && 'team' in owner && owner.team === team) continue
        t = circleEntry(x, y, dx, dy, (aaRadius + projectileInterceptRadius(target)) * aaFactor)
      }
    }
    if (t < nearest || (t === nearest && id !== undefined && target.id < id)) {
      nearest = t
      id = target.id
    }
  }
  return id === undefined ? undefined : { id, point: { x: from.x + dx * nearest, y: from.y + dy * nearest, z: 0 } }
}
