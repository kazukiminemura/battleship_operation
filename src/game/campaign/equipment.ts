import type { CampaignProgress } from './progress'

export const equipmentTreeIds = ['artillery', 'defense', 'torpedo', 'missile', 'special', 'systems'] as const

// Root, two branches, then one further upgrade on each branch.
const steps = [
  { parent: 0, cost: 500 },
  { parent: 1, cost: 900 },
  { parent: 1, cost: 900 },
  { parent: 2, cost: 1500 },
  { parent: 3, cost: 1500 },
]
export const refitFamilies = ['frame', 'forward', 'aft', 'support'] as const
export const fleetFamilies = [...refitFamilies, 'escort'] as const
export type FleetFamily = typeof fleetFamilies[number]

const projectsFor = (families: readonly string[]) => families.flatMap(tree => steps.map(({ parent, cost }, index) => ({
  tree, id: `${tree}-${index + 1}`,
  requires: parent ? `${tree}-${parent}` : null,
  cost,
})))

export const equipmentProjects = projectsFor(equipmentTreeIds)
export const fleetProjects = projectsFor(fleetFamilies)
const projects = [...equipmentProjects, ...fleetProjects]

/** One active refit per slot. Never trust an unresearched item from storage. */
export function activeRefits(equipment: readonly string[], value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return refitFamilies.flatMap(family => {
    const match = fleetProjects.find(p => p.tree === family && value.includes(p.id) && equipment.includes(p.id))
    return match ? [match.id] : []
  })
}

export function toggleRefit(p: CampaignProgress, id: string): CampaignProgress {
  const item = fleetProjects.find(project => project.id === id)
  if (!item || item.tree === 'escort' || !p.equipment.includes(id)) return p
  const others = p.refits.filter(active => !active.startsWith(item.tree + '-'))
  return { ...p, refits: p.refits.includes(id) ? others : [...others, id] }
}

export function restoreEquipment(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const ids = new Set(value)
  const valid: string[] = []
  for (const { id, requires } of projects) {
    if (ids.has(id) && (!requires || valid.includes(requires))) valid.push(id)
  }
  return valid
}

export function developEquipment(p: CampaignProgress, id: string): CampaignProgress {
  const project = projects.find(item => item.id === id)
  if (!project || p.equipment.includes(id) || p.credits < project.cost ||
    (project.requires && !p.equipment.includes(project.requires))) return p
  return { ...p, credits: p.credits - project.cost, equipment: [...p.equipment, id] }
}
