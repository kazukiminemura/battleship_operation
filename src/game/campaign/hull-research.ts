import { getHullsByClass, NATIONAL_HULLS, hullById, type HullCatalogEntry } from '../data/hull-catalog'
import type { PlayerShipType } from '../data/masterdata'
import type { CampaignProgress } from './progress'
import { hasShip } from './ship-research'

export const hullCosts = {
  destroyer: [600, 1200],
  cruiser: [1200, 2400],
  battleship: [2000, 4000],
} as const

export function hullSeries(type: PlayerShipType) {
  return getHullsByClass(type).filter(h => h.templateId !== 'hull.bb.yukimura')
}

export function availableHulls(p: CampaignProgress, type: PlayerShipType) {
  if (!hasShip(p, type)) return []
  const series = hullSeries(type).slice(0, p.hullLevels[type])
  const special = getHullsByClass(type, p.unlocked).filter(h => h.templateId === 'hull.bb.yukimura')
  const owned = new Set(p.nationalHulls)
  return [...series, ...special, ...NATIONAL_HULLS.filter(h => h.shipType === type && owned.has(h.templateId))]
}

export function developNationalHull(p: CampaignProgress, id: string): CampaignProgress {
  const hull = hullById.get(id)
  if (!hull?.national || !hasShip(p, hull.shipType) || p.nationalHulls.includes(id)) return p
  const { cost, requires } = hull.national
  if (p.credits < cost || (requires && !p.nationalHulls.includes(requires))) return p
  return { ...p, credits: p.credits - cost, nationalHulls: [...p.nationalHulls, id] }
}

// The source table lists prerequisites before the variants that depend on them.
export function restoreNationalHulls(p: CampaignProgress, value: unknown) {
  if (!Array.isArray(value)) return []
  const saved = new Set(value)
  const owned = new Set<string>()
  for (const { templateId, shipType, national } of NATIONAL_HULLS) {
    if (saved.has(templateId) && hasShip(p, shipType) && (!national.requires || owned.has(national.requires))) {
      owned.add(templateId)
    }
  }
  return [...owned]
}

export function canUseHull(p: CampaignProgress, hull: HullCatalogEntry) {
  return availableHulls(p, hull.shipType).includes(hull)
}

export function developHull(p: CampaignProgress, type: PlayerShipType, target: number): CampaignProgress {
  if (!hasShip(p, type) || target !== p.hullLevels[type] + 1) return p
  const cost = hullCosts[type][target - 2]
  if (cost === undefined || cost > p.credits) return p
  return { ...p, credits: p.credits - cost, hullLevels: { ...p.hullLevels, [type]: target } }
}

// Saves predating hull research earned regular hulls by highest stage reached.
export function restoreHullLevels(p: CampaignProgress, data: CampaignProgress['hullLevels'] | undefined) {
  for (const type of ['destroyer', 'cruiser', 'battleship'] as const) {
    if (!hasShip(p, type)) continue
    const level = data === undefined ? hullSeries(type).filter(h => h.minStage <= p.unlocked).length : data?.[type]
    p.hullLevels[type] = level === 2 || level === 3 ? level : 1
  }
}
