import type { WeaponType } from '../simulation/types'

export const escortProjects = [
  { id: 'escort-1', label: '直衛駆逐艦', attack: '主砲・対空砲' },
  { id: 'escort-2', label: '雷撃駆逐艦', attack: '重魚雷・誘導弾' },
  { id: 'escort-3', label: '防空巡洋艦', attack: '副砲・対空砲' },
  { id: 'escort-4', label: '雷撃巡洋艦', attack: '重魚雷・主砲' },
  { id: 'escort-5', label: '誘導巡洋艦', attack: '対空・巡航弾' },
] as const

export type EscortRole = 'guard' | 'aa' | 'torpedo' | typeof escortProjects[number]['id']

// Keep each template's native ammunition, weapon variants and number of mounts.
export const escortLoadouts: Record<EscortRole, { templateId: string; types: WeaponType[] }> = {
  guard: { templateId: 'hull.dd.improved', types: ['gun'] },
  aa: { templateId: 'hull.dd.improved', types: ['aa'] },
  torpedo: { templateId: 'hull.dd.improved', types: ['torpedo'] },
  'escort-1': { templateId: 'hull.dd.elite', types: ['gun', 'aa'] },
  'escort-2': { templateId: 'hull.dd.elite', types: ['torpedo', 'missile'] },
  'escort-3': { templateId: 'hull.cruiser.player', types: ['secondary', 'aa'] },
  'escort-4': { templateId: 'hull.cl.heavy', types: ['gun', 'torpedo'] },
  'escort-5': { templateId: 'hull.ca.elite', types: ['aa', 'missile'] },
}
