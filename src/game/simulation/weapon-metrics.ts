import type { Metrics } from './types'

export function addWeaponTotal(totals: Record<string, number>, id: string, amount: number) {
  return { ...totals, [id]: (totals[id] ?? 0) + amount }
}

export function recordShots(metrics: Metrics, id: string, shots: number): Metrics {
  return {
    ...metrics,
    playerAmmoSpent: metrics.playerAmmoSpent + shots,
    shotCountByWeapon: addWeaponTotal(metrics.shotCountByWeapon, id, shots),
  }
}

// Intercepts credit a hit without adding an entry to the damage report.
export function recordWeaponHit(metrics: Metrics, id: string, damage?: number): Metrics {
  const hitCountByWeapon = addWeaponTotal(metrics.hitCountByWeapon, id, 1)
  if (damage === undefined) return { ...metrics, hitCountByWeapon }
  return { ...metrics, hitCountByWeapon, damageByWeapon: addWeaponTotal(metrics.damageByWeapon, id, damage) }
}
