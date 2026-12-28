import type { WeaponType } from '../simulation/types'

// Filter native mounts without changing ammunition or weapon variants.
function loadout(templateId: string, ...types: WeaponType[]) {
  return { templateId, types }
}

// Only older saves can supply these ships.
const legacyEscorts = [
  { id: 'guard', label: '護衛艦', legacy: true, ...loadout('hull.dd.improved', 'gun') },
  { id: 'aa', label: '防空艦', legacy: true, ...loadout('hull.dd.improved', 'aa') },
  { id: 'torpedo', label: '雷撃艦', legacy: true, ...loadout('hull.dd.improved', 'torpedo') },
] as const

export const escortProjects = [
  { id: 'escort-1', label: '直衛駆逐艦', attack: '主砲・対空砲', ...loadout('hull.dd.elite', 'gun', 'aa') },
  { id: 'escort-2', label: '雷撃駆逐艦', attack: '重魚雷・誘導弾', ...loadout('hull.dd.elite', 'torpedo', 'missile') },
  { id: 'escort-3', label: '防空巡洋艦', attack: '副砲・対空砲', ...loadout('hull.cruiser.player', 'secondary', 'aa') },
  { id: 'escort-4', label: '雷撃巡洋艦', attack: '重魚雷・主砲', ...loadout('hull.cl.heavy', 'gun', 'torpedo') },
  { id: 'escort-5', label: '誘導巡洋艦', attack: '対空・巡航弾', ...loadout('hull.ca.elite', 'aa', 'missile') },
] as const

export const escortShop = [
  { id: 'destroyer', label: '駆逐艦', attack: '主砲・魚雷', price: 300, ...loadout('hull.dd.elite', 'gun', 'torpedo') },
  { id: 'lightCruiser', label: '軽巡洋艦', attack: '主砲・酸素魚雷', price: 800, ...loadout('hull.cruiser.light', 'gun', 'torpedo') },
  { id: 'cruiser', label: '重巡洋艦', attack: '主砲・副砲・対空', price: 1400, ...loadout('hull.ca.elite', 'gun', 'secondary', 'aa') },
  { id: 'battleship', label: '戦艦', attack: '40.6cm砲・副砲・対空', price: 2400, ...loadout('hull.bb.fast', 'gun', 'secondary', 'aa') },
] as const
export type PurchasedEscort = typeof escortShop[number]['id']

const escorts = [...legacyEscorts, ...escortProjects, ...escortShop]
export type EscortRole = typeof escorts[number]['id']

export function escortFor(id: unknown) {
  return escorts.find(role => role.id === id)
}
