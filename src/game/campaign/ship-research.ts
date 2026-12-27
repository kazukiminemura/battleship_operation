import type { PlayerShipType } from '../data/masterdata'
import type { CampaignProgress } from './progress'

export type ShipProject = PlayerShipType | 'lightCruiser'

export const shipProjects = {
  destroyer: { name: '駆逐艦', requires: null, cost: 0 },
  lightCruiser: { name: '軽巡洋艦', requires: 'destroyer', cost: 500 },
  cruiser: { name: '重巡洋艦', requires: 'lightCruiser', cost: 700 },
  battleship: { name: '戦艦', requires: 'cruiser', cost: 3200 },
} as const

export const shipProjectOrder = ['destroyer', 'lightCruiser', 'cruiser', 'battleship'] as const
export const prototypeFamilies = shipProjectOrder.map(type => shipProjects[type].name)

export function equipmentClassName(type: PlayerShipType) {
  return type === 'cruiser' ? '軽巡・重巡' : shipProjects[type].name
}

export function shipProjectForFamily(family: string): ShipProject {
  if (family === '航空戦艦') return 'battleship'
  return shipProjectOrder.find(type => shipProjects[type].name === family) ?? 'cruiser'
}

export function currentShipProject(p: CampaignProgress): ShipProject {
  return p.lightCruiserOnly ? 'lightCruiser' : p.shipClass
}

export function hasShip(p: CampaignProgress, type: ShipProject) {
  return shipProjectOrder.indexOf(type) <= shipProjectOrder.indexOf(currentShipProject(p))
}

export function developShip(p: CampaignProgress, type: ShipProject): CampaignProgress {
  const { requires, cost } = shipProjects[type]
  if (requires !== currentShipProject(p) || p.credits < cost) return p
  const next = { ...p, credits: p.credits - cost }
  if (type === 'lightCruiser') return { ...next, shipClass: 'cruiser', lightCruiserOnly: true }
  delete next.lightCruiserOnly
  return { ...next, shipClass: type }
}
