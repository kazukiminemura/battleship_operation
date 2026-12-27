import { getHullsByClass, NATIONAL_HULLS, hullById, type HullCatalogEntry } from '../data/hull-catalog'
import type { PlayerShipType } from '../data/masterdata'
import type { CampaignProgress } from './progress'
import { LIGHT_CRUISER_ID, PROTOTYPE_HULLS, YUKIMURA_ID } from '../data/default-armament'
import { hasShip, shipProjectForFamily, type ShipProject } from './ship-research'

// Existing saves can still use the larger hulls they earned before prototype unification.
function legacySeries(type: PlayerShipType) {
  return getHullsByClass(type).filter(h => h.templateId !== YUKIMURA_ID && h.templateId !== LIGHT_CRUISER_ID)
}

export function prototypeHull(type: ShipProject) {
  return hullById.get(type === 'lightCruiser' ? LIGHT_CRUISER_ID : PROTOTYPE_HULLS[type])!
}

export function availableHulls(p: CampaignProgress, type: PlayerShipType) {
  const series = hasShip(p, type) ? legacySeries(type).slice(0, p.hullLevels[type]) : []
  if (type === 'cruiser' && hasShip(p, 'lightCruiser')) series.push(prototypeHull('lightCruiser'))
  if (!series.length) return []
  const yukimura = hullById.get(YUKIMURA_ID)!
  if (type === yukimura.shipType && p.unlocked >= yukimura.minStage) series.push(yukimura)
  const owned = new Set(p.nationalHulls)
  return series.concat(NATIONAL_HULLS.filter(h => h.shipType === type && owned.has(h.templateId)))
}

export function developNationalHull(p: CampaignProgress, id: string): CampaignProgress {
  const hull = hullById.get(id)
  if (!hull?.national || !hasShip(p, shipProjectForFamily(hull.national.family)) || p.nationalHulls.includes(id)) return p
  const { cost, requires } = hull.national
  if (p.credits < cost || (requires && !p.nationalHulls.includes(requires))) return p
  return { ...p, credits: p.credits - cost, nationalHulls: [...p.nationalHulls, id] }
}

// The source table lists prerequisites before the variants that depend on them.
export function restoreNationalHulls(p: CampaignProgress, value: unknown) {
  if (!Array.isArray(value)) return []
  const saved = new Set(value)
  const owned = new Set<string>()
  for (const { templateId, national } of NATIONAL_HULLS) {
    if (saved.has(templateId) && hasShip(p, shipProjectForFamily(national.family)) && (!national.requires || owned.has(national.requires))) {
      owned.add(templateId)
    }
  }
  return [...owned]
}

export function canUseHull(p: CampaignProgress, hull: HullCatalogEntry) {
  return availableHulls(p, hull.shipType).includes(hull)
}

// Saves predating hull research earned regular hulls by highest stage reached.
export function restoreHullLevels(p: CampaignProgress, data: CampaignProgress['hullLevels'] | undefined) {
  for (const type of ['destroyer', 'cruiser', 'battleship'] as const) {
    if (!hasShip(p, type)) continue
    const level = data === undefined ? legacySeries(type).filter(h => h.minStage <= p.unlocked).length : data?.[type]
    p.hullLevels[type] = level === 2 || level === 3 ? level : 1
  }
}
