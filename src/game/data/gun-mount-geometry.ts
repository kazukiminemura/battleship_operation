import { GUN_PROFILES } from '../simulation/gun-profiles'
import type { WeaponType } from '../simulation/types'

// Only these legacy layouts store the crosswise rack as rotation zero.
export function isMetricLauncher(id: string) {
  return /^weapon\.torpedo\.(533mm\.basic|610mm\.(dd|cl|bb))$/.test(id)
}

export function weaponBearing(id: string, rotation: number) {
  return rotation - (isMetricLauncher(id) ? 90 : 0)
}

export const GUN_MOUNT_HEIGHTS = [0, 2, 4, 6, 8] as const
export const DESIGN_CELL_METERS = 1.25
export interface GunMountGeometry {
  bodyLength: number; bodyWidth: number; bodyHeight: number
  barrelRoot: number; barrelLength: number; barrelHeight: number; barrelRadius: number; barrelSpacing: number
}

export function isGunMount(type?: WeaponType): boolean {
  return type === 'gun' || type === 'secondary' || type === 'aa'
}

export function gunMountGeometry(weaponId: string, type: WeaponType, length: number, width: number): GunMountGeometry {
  const profile = GUN_PROFILES[weaponId]
  // Fictional main batteries without a specified bore need a barrel and silhouette
  // proportional to their housing. This visual estimate never changes damage.
  const fallback = type === 'gun' ? Math.max(127, 38 * length) : type === 'aa' ? 40 : 127
  const caliber = profile?.caliber ?? (Number(weaponId.match(/(\d+)mm/)?.[1]) || fallback)
  // Match the 127, 203 and 460 mm kits (roughly 35 bore diameters across).
  // Limit overhang on compact mounts and keep super-heavy batteries usable.
  const compact = type === 'aa' || (type === 'secondary' && caliber <= 76)
  if (type === 'gun' && width > DESIGN_CELL_METERS) {
    width = Math.max(width, Math.min(width * 1.7, caliber * .035, 22))
    length = Math.max(length, Math.min(length * 1.65, width * .8))
  } else if (compact) {
    // Leave room for adjacent firing lanes on the narrow side decks.
    width *= .68
    length *= .85
  } else if (type === 'secondary') {
    length = Math.max(length, width * .65)
  }
  const bodyHeight = compact ? Math.max(1.1, width * .36)
    : Math.max(1.3, 1 + caliber * .009, width * .32)
  const tubeLength = caliber / 1000 * (profile?.barrelLength ?? 40)
  // The bore-length profile includes the portion inside the turret. Draw only the
  // forward tube, and bound its projection for the compact designer housings.
  const visibleLength = Math.max(.45, Math.min(tubeLength * .62, length * 1.35))
  return { bodyLength: length, bodyWidth: width, bodyHeight,
    barrelRoot: length * .38, barrelLength: visibleLength,
    barrelHeight: bodyHeight * .7, barrelRadius: caliber / 2000 + .04, barrelSpacing: width * .18,
  }
}

export function normalizedMountHeight(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(8, Math.round(value / 2) * 2)) : 0
}
