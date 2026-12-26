import type { PlayerShipType } from '../data/masterdata'
import type { CampaignProgress } from './progress'

export const shipProjects = {
  destroyer: { name: '駆逐艦', requires: null, cost: 0 },
  cruiser: { name: '巡洋艦', requires: 'destroyer', cost: 1200 },
  battleship: { name: '戦艦', requires: 'cruiser', cost: 3200 },
} as const

export function hasShip(p: CampaignProgress, type: PlayerShipType) {
  return type === 'destroyer' || type === p.shipClass || shipProjects[p.shipClass].requires === type
}

export function developShip(p: CampaignProgress, type: PlayerShipType): CampaignProgress {
  const project = shipProjects[type]
  if (project.requires !== p.shipClass || p.credits < project.cost) return p
  return { ...p, shipClass: type, credits: p.credits - project.cost }
}
