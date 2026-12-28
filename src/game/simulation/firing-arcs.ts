import { forwardBattery } from '../data/weapon-branches'
import { weaponBearing } from '../data/gun-mount-geometry'
import type { ShipEntity, Vec3, WeaponMount, WeaponType } from './types'

function legacyMountFromWeaponId(weaponId: string): { x: number; y: number } | undefined {
  if (weaponId.includes('.port')) return { x: -0.7, y: 0 }
  if (weaponId.includes('.starboard')) return { x: 0.7, y: 0 }
  if (weaponId.includes('.aft')) return { x: 0, y: 0.7 }
  if (weaponId.includes('.forward')) return { x: 0, y: -0.7 }
  return undefined
}

export function pointsInboard(ship: ShipEntity, slot: number, index: number, target: Vec3) {
  const weapon = ship.weapons[slot]!
  if (weapon.type === 'missile') return false
  const side = (weapon.mounts?.[index] ?? weapon).mount?.x ?? legacyMountFromWeaponId(weapon.id)?.x ?? 0
  if (Math.abs(side) <= .18) return false
  const across = (target.y - ship.pos.y) * Math.cos(ship.angle) - (target.x - ship.pos.x) * Math.sin(ship.angle)
  return side * across < -1e-7
}

// The flagship's main batteries fire on command, independently of their visual traverse.
export function firesImmediately(actorId: string, type: WeaponType) {
  return actorId === 'ship.player' && type === 'gun'
}

export interface FiringArc {
  center: number
  width: number
}

// A fixed bow sector takes precedence over saved rotations and legacy broad arcs.
export function mountedFiringArc(id: string, type: WeaponType, entry: WeaponMount): FiringArc {
  if (forwardBattery(id)) return degreesArc(0, 30)
  if (entry.firingArc) return entry.firingArc
  const bearing = entry.rotation === undefined ? undefined : weaponBearing(id, entry.rotation)
  return firingArcForWeapon(type, entry.mount ?? legacyMountFromWeaponId(id), bearing)
}

export function firingArcForWeapon(type: WeaponType, mount?: { x: number; y: number }, rotation?: number): FiringArc {
  const x = mount?.x ?? 0
  const y = mount?.y ?? 0

  if (type === 'aa' || type === 'missile') return fullArc()

  if (type === 'torpedo') {
    // The plan and world both put port above a right-facing bow.
    if (Math.abs(x) > .18) return degreesArc(rotation ?? Math.sign(x) * 90, 86)
    return degreesArc(rotation ?? (y > .5 ? 180 : 0), 70)
  }

  if (type === 'secondary') {
    if (Math.abs(x) > .48) return degreesArc(rotation ?? Math.sign(x) * 90, 220)
    return Math.abs(y) > .56 ? degreesArc(rotation ?? (y > 0 ? 180 : 0), 300) : fullArc()
  }

  // Mount position determines traverse width. Only legacy mounts lack a barrel bearing.
  if (Math.abs(y) > .48) return degreesArc(rotation ?? (y > 0 ? 180 : 0), 270)
  if (Math.abs(x) > .18) return degreesArc(rotation ?? -Math.sign(x) * 65, 250)
  return degreesArc(rotation ?? 0, 320)
}

export function isDirectionWithinFiringArc(relativeAngle: number, arc: FiringArc): boolean {
  if (arc.width >= Math.PI * 2 - 0.001) return true
  return Math.abs(normalizeAngle(relativeAngle - arc.center)) <= arc.width / 2
}

export function firingArcLabel(arc: FiringArc): string {
  if (arc.width >= Math.PI * 2 - 0.001) return '全周'
  const deg = Math.round(normalizeDegrees(arc.center * 180 / Math.PI))
  const width = Math.round(arc.width * 180 / Math.PI)
  const direction = deg === 0 ? '前方'
    : deg === 180 ? '後方'
      : deg === 90 ? '右舷'
        : deg === 270 ? '左舷'
          : `${deg}°`
  return `${direction} ${width}°`
}

function degreesArc(centerDegrees: number, widthDegrees: number): FiringArc {
  return {
    center: normalizeAngle(centerDegrees * Math.PI / 180),
    width: Math.min(Math.PI * 2, Math.max(0, widthDegrees * Math.PI / 180)),
  }
}

function fullArc(): FiringArc {
  return { center: 0, width: Math.PI * 2 }
}

function normalizeAngle(angle: number): number {
  let a = angle
  while (a <= -Math.PI) a += Math.PI * 2
  while (a > Math.PI) a -= Math.PI * 2
  return a
}

function normalizeDegrees(degrees: number): number {
  return ((degrees % 360) + 360) % 360
}
