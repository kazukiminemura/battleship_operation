import type { WeaponType } from '../simulation/types'

export const escortProjects = [
  { id: 'escort-1', label: '直衛駆逐艦', attack: '主砲・対空砲' },
  { id: 'escort-2', label: '雷撃駆逐艦', attack: '重魚雷・誘導弾' },
  { id: 'escort-3', label: '防空巡洋艦', attack: '副砲・対空砲' },
  { id: 'escort-4', label: '雷撃巡洋艦', attack: '重魚雷・主砲' },
  { id: 'escort-5', label: '誘導巡洋艦', attack: '対空・巡航弾' },
] as const

export const escortShop = [
  { id: 'destroyer', label: '駆逐艦', attack: '主砲・魚雷', price: 300 },
  { id: 'lightCruiser', label: '軽巡洋艦', attack: '主砲・酸素魚雷', price: 800 },
  { id: 'cruiser', label: '重巡洋艦', attack: '主砲・副砲・対空', price: 1400 },
  { id: 'battleship', label: '戦艦', attack: '40.6cm砲・副砲・対空', price: 2400 },
] as const
export type PurchasedEscort = typeof escortShop[number]['id']
export type EscortRole = 'guard' | 'aa' | 'torpedo' | typeof escortProjects[number]['id'] | PurchasedEscort

// Keep each template's native ammunition, weapon variants and number of mounts.
export const escortLoadouts: Record<EscortRole, { templateId: string; types: WeaponType[] }> = {
  destroyer: { templateId: 'hull.dd.elite', types: ['gun', 'torpedo'] },
  lightCruiser: { templateId: 'hull.cruiser.light', types: ['gun', 'torpedo'] },
  cruiser: { templateId: 'hull.ca.elite', types: ['gun', 'secondary', 'aa'] },
  battleship: { templateId: 'hull.bb.fast', types: ['gun', 'secondary', 'aa'] },
  guard: { templateId: 'hull.dd.improved', types: ['gun'] },
  aa: { templateId: 'hull.dd.improved', types: ['aa'] },
  torpedo: { templateId: 'hull.dd.improved', types: ['torpedo'] },
  'escort-1': { templateId: 'hull.dd.elite', types: ['gun', 'aa'] },
  'escort-2': { templateId: 'hull.dd.elite', types: ['torpedo', 'missile'] },
  'escort-3': { templateId: 'hull.cruiser.player', types: ['secondary', 'aa'] },
  'escort-4': { templateId: 'hull.cl.heavy', types: ['gun', 'torpedo'] },
  'escort-5': { templateId: 'hull.ca.elite', types: ['aa', 'missile'] },
}
