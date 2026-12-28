import { TICKS_PER_SECOND } from '../simulation/ticker'

export function machineGunSpeed(mm: number) {
  return (900 + (25 - mm) * 5) / TICKS_PER_SECOND
}

function maxBarrelLength(mm: number) {
  return mm > 254 ? 65 : 70
}

// Approximate naval muzzle velocities, anchored to 10 cm L/65, 12.7 cm L/50,
// 20.3 cm L/50 and 46 cm L/45. Fictional guns use the nearest class.
export function muzzleSpeedMps(mm = 100, barrelLength = 45) {
  if (mm >= 381) return 780 + 4 * (barrelLength - 45)
  if (mm >= 203) return 840 + 6 * (barrelLength - 50)
  if (mm === 127) return 915 + 6 * (barrelLength - 50)
  return 1000 + 8 * (barrelLength - 65)
}

const reloadBands: [maxCaliberMm: number, seconds: number][] = [
  [100, 4], [127, 5], [155, 5.5], [203, 6], [254, 7],
  [305, 8], [356, 9], [410, 10], [460, 11], [508, 12],
  [560, 13], [610, 14], [800, 16],
]

export function gunReloadSeconds(mm: number) {
  for (const [max, seconds] of reloadBands) if (mm <= max) return seconds
  return 20
}

export const bores = [
  [100, 127], [140], [152, 155], [203, 254], [280], [305, 356],
  [381, 406, 410], [432, 457, 460], [508], [560, 610], [800], [1000],
]
export const lengths = [30, 35, 40, 45, 50, 55, 60, 65, 70]

const originalIds: Record<string, string> = {
  '508mm.l65': '508mm.long', '610mm.l60': '610mm.long', '800mm.l60': '800mm.super',
}

export function gunSizes() {
  return bores.flatMap((sizes, bore) => sizes.flatMap(mm =>
    lengths.flatMap((length, step) => {
      // The 70-caliber profile is available through 25.4 cm only.
      if (length > maxBarrelLength(mm)) return []
      const key = mm + 'mm.l' + length
      const original = originalIds[key]
      return [{ mm, length, bore, step, key: original ?? key, original: !!original }]
    })))
}
