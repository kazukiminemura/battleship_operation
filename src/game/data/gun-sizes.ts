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

export function gunReloadSeconds(mm: number) {
  if (mm <= 100) return 4
  if (mm <= 127) return 7.5
  if (mm <= 155) return 10
  if (mm <= 203) return 15
  if (mm <= 356) return 18
  if (mm <= 410) return 20
  if (mm <= 460) return 22
  // At standard 2× speed, super-heavy guns take 12–18 seconds between salvos.
  return Math.round(12 + mm * .024)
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
