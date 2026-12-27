import { engineSeries } from '../data/propulsion'
import { exhaustSeries } from '../data/exhaust'
import { isWeaponFamily, machinegunGroup, rocketDepth, starterDepth, starterMine, weaponModels } from '../data/weapon-branches'
import { auxiliaryGroups, auxiliaryEntry, auxiliaryMilestones } from '../data/auxiliary-research'
import { firstGun, gunRewards } from '../data/gun-research'
import { bridgeSeries, equipmentSeries } from '../data/equipment-series'
import { researchRewards } from '../data/research-rewards'
import type { CampaignProgress } from './progress'

const legacyTreeIds = ['artillery', 'defense', 'torpedo', 'missile', 'special', 'systems'] as const

export const equipmentTreeIds = [...legacyTreeIds, 'machinegun', 'engine', 'asw'] as const

// Root, two branches, then one further upgrade on each branch.
const steps = [
  { parent: 0, cost: 400 },
  { parent: 1, cost: 700 },
  { parent: 1, cost: 700 },
  { parent: 2, cost: 2200 },
  { parent: 3, cost: 2200 },
] as const
export const refitFamilies = ['frame', 'forward', 'aft', 'support'] as const
export const fleetFamilies = [...refitFamilies, 'escort'] as const
export type FleetFamily = typeof fleetFamilies[number]

const projectsFor = <T extends string>(families: readonly T[]) => families.flatMap(tree => steps.map(({ parent, cost }, index) => ({
  tree, id: `${tree}-${index + 1}`,
  requires: parent ? `${tree}-${parent}` : null,
  cost,
})))

// The first model opens the next category. Later models are optional upgrades.
const branches: Record<string, string> = {
  'defense-1': 'artillery-1.1', 'torpedo-1': 'artillery-1.2',
  'missile-1': 'artillery-2.1', 'special-1': 'artillery-3.1',
  'artillery-3': 'artillery-2.3',
  'systems-2': 'systems-1.1', 'systems-3': 'systems-1.3',
}

function prerequisite(project: string, parent: string | null, index: number) {
  if (project === 'systems-1') return index === 1 ? null : 'systems-1.2@1'
  if (index) return project + '.' + index + '@1'
  const previous = branches[project] ?? (parent && parent + '.3')
  return previous && previous + (previous.startsWith('artillery-') && !project.startsWith('artillery-') ? '@bore' : '@1')
}

function models(project: string, originals: string[]) {
  const groups = new Map<string, string[]>()
  const add = (mark: string, id: string) => {
    if (!groups.has(mark)) groups.set(mark, [])
    groups.get(mark)!.push(id)
  }
  const numbered = originals.some(id => equipmentSeries(id).length)
  const improved = originals.some(id => id.endsWith('.ii'))
  const caliber = project.startsWith('artillery-') && project !== 'artillery-1'
  for (const id of originals) {
    const series = equipmentSeries(id)
    if (series.length) for (const part of series) add(part.mark, part.id)
    else if (numbered) add('1', id)
    else if (improved) add(id.endsWith('.ii') ? 'Ⅱ' : 'Ⅰ', id)
    else if (id.includes('gun.laser.band')) add('αβγδε'[Number(id.at(-1))]!, id)
    else if (caliber) {
      const length = id.match(/\.l(\d+)$/)?.[1] ??
        (id.endsWith('508mm.long') ? '65' : /\.(long|super)$/.test(id) ? '60' : '')
      add(length ? length + '口径' : '標準', id)
    } else add('標準', id)
  }
  const order = ['標準', '55口径', '60口径', '65口径', '70口径', 'Ⅰ', 'Ⅱ', ...'1234567αβγδε']
  return order.filter(mark => groups.has(mark)).map(mark => ({ mark, partIds: groups.get(mark)! }))
}

const originalProjects = projectsFor(legacyTreeIds).map(project => ({
  ...project,
  rewards: researchRewards[project.id]!.map(([name, keys], index) => {
    const id = project.id + '.' + (index + 1)
    const originals = keys.split(' ').map(key => key.startsWith('part.') ? key : 'part.weapon.weapon.' + key)
    const ranks = models(project.id, originals)
    const lastOld = ranks.map(rank => rank.partIds.some(part => originals.includes(part))).lastIndexOf(true)
    const levels = ranks.map((rank, i) => ({
      ...rank, id: id + '@' + (i + 1),
      requires: i ? id + '@' + i : prerequisite(project.id, project.requires, index),
      legacy: i <= lastOld ? [project.id, id] : [],
    }))
    return { id, projectId: project.id, name, levels, partIds: levels.flatMap(level => level.partIds) }
  }),
}))

const oldGuns = originalProjects.filter(p => p.tree === 'artillery').flatMap(p => p.rewards.flatMap(r => r.levels))
export const frontBridge = 'systems-1.2'
export const rearBridge = 'systems-1.3'
const oldBridges = originalProjects.find(p => p.id === 'systems-1')!.rewards.slice(1)
const bridgeGates = new Map<string, string[]>()

function nationalBridges(reward: typeof oldBridges[number]) {
  const front = reward.id === frontBridge
  const cost = front ? 50 : 70
  const bases = bridgeSeries.filter(id => id.includes(front ? '.front.' : '.rear.'))
  // Auxiliary research accepts the first model of any country and class.
  bridgeGates.set(reward.id + '@1', bases)
  const levels = bases.flatMap(base => {
    const series = equipmentSeries(base)
    return series.map(({ id, mark }, index) => {
      const old = reward.levels.find(l => l.partIds.includes(id))
      return {
        id, mark, cost: cost + 20 * index, partIds: [id],
        requires: index ? series[index - 1]!.id : front ? null : base.replace('.rear.', '.front.'),
        // The US destroyer rear bridge beta was not in the original series.
        legacy: old && id !== 'part.bridge.dd.rear.us.mkbeta' ? [old.id, ...old.legacy] : [],
      }
    })
  })
  return { ...reward, cost, levels, partIds: levels.flatMap(l => l.partIds) }
}

const oldAuxiliary = originalProjects.filter(p => p.tree === 'systems')
  .flatMap(p => p.rewards.filter(r => !oldBridges.includes(r)).flatMap(r => r.levels))

// Keep historical bundles frozen so loading one never grants newly added models.
const newAuxiliary = auxiliaryGroups.flatMap(group => group.branches.map(key => 'part.aux.' + key))
  .filter(base => !oldAuxiliary.some(level => level.partIds.includes(base)))

function auxiliaryLevels(reward: typeof oldBridges[number], slot: number) {
  const bases = researchRewards[reward.projectId]![slot]![1].split(' ')
  if (reward.id === 'systems-1.1') bases.push(...newAuxiliary)
  const levels = bases.flatMap(base => {
    const { gate, cost } = auxiliaryEntry(base)
    const variants = equipmentSeries(base)
    const series = variants.length ? variants : [{ id: base, mark: '標準' }]
    return series.map(({ id, mark }, index) => {
      const old = reward.levels.find(l => l.partIds.includes(id))
      return {
        id, mark, cost: gate === null ? 60 * index : cost + 20 * index, partIds: [id],
        requires: index ? series[index - 1]!.id : auxiliaryMilestones.get(id)?.[0] ?? gate,
        legacy: old ? [old.id, ...old.legacy] : [],
      }
    })
  })
  return { ...reward, cost: levels[0]?.cost ?? 0, levels, partIds: levels.flatMap(l => l.partIds) }
}

const oldBundles = [...oldAuxiliary, ...originalProjects.filter(p => isWeaponFamily(p.tree))
  .flatMap(project => project.rewards.flatMap(reward => reward.levels))]

// Price the actual research path, independent of how old save bundles grouped parts.
const weaponEntry = { defense: 50, torpedo: 80, missile: 150, special: 220 }

function weaponLevels(reward: typeof oldBridges[number], entry: number) {
  const levels = reward.levels.flatMap(old => old.partIds.map(id => {
    const { mark, requires } = weaponModels.get(id)!
    let cost = id === starterMine || id === starterDepth ? 0 : entry
    let parent = requires && weaponModels.get(requires)
    while (parent) {
      cost += 20
      parent = parent.requires && weaponModels.get(parent.requires)
    }
    return { id, mark, requires, cost, partIds: [id], legacy: [old.id, ...old.legacy] }
  }))
  return { ...reward, cost: levels[0]!.cost, levels }
}

// The free 20 mm starter opens all three calibres. These models have no legacy bundle IDs.
const machinegunProject = {
  tree: 'machinegun', id: 'machinegun-1', requires: null,
  rewards: machinegunGroup.columns.map((column, i) => {
    const levels = column.ids.map((id, j) => {
      const { mark, requires } = weaponModels.get(id)!
      return { id, mark, requires, cost: 40 * (1 + i + j), partIds: [id], legacy: [] as string[] }
    })
    return { id: 'machinegun-1.' + (i + 1), projectId: 'machinegun-1', name: column.name,
      cost: levels[0]!.cost, levels, partIds: column.ids }
  }),
}

// The first light steam plant and small funnel are supplied with every prototype.
const enginePrices = {
  boiler: [0, 100, 150, 250, 400, 600, 800],
  turbine: [0, 100, 150, 250, 400, 600, 800],
  gas: [300, 500, 650, 900, 1200],
  nuclear: [650, 1000, 1300, 1600, 2000],
  small: [0, 70, 100, 130, 200, 300, 400],
  large: [130, 160, 230, 330, 450, 600, 800],
}
const engineProjects = [engineSeries, exhaustSeries].map((series, group) => {
  const projectId = 'engine-' + (group + 1)
  const rewards = series.map(({ key, name, models }, column) => {
    const levels = models.map(({ partId }, index) => ({
      id: partId, mark: 'ⅠⅡⅢⅣⅤⅥⅦ'[index]!,
      cost: key === 'small' && !index && partId !== 'part.funnel.small' ? 50 : enginePrices[key][index]!,
      requires: models[index - 1]?.partId ?? null, partIds: [partId], legacy: [] as string[],
    }))
    return { id: projectId + '.' + (column + 1), projectId, name, cost: levels[0]!.cost,
      levels, partIds: levels.map(l => l.id) }
  })
  return { tree: 'engine', id: projectId, requires: null, rewards }
})

export const aaRequirements = ['part.weapon.weapon.secondary.127mm.dual', 'part.weapon.weapon.aa.machinegun.25mm.3'] as const
export const aaUnlock = { bridge: 'part.bridge.bb.aa', funnel: 'part.funnel.large.aa' } as const
const legacyAA: Record<string, string> = {
  [aaUnlock.bridge]: 'part.bridge.bb.front.jp',
  [aaUnlock.funnel]: 'part.funnel.large',
}

// Keep legacy purchase IDs, including the VLS reward formerly under missile-5.
const aswVls = originalProjects.find(p => p.id === 'missile-5')!.rewards[1]!
export const equipmentProjects = [...originalProjects.map(project => {
  const tree = project.tree
  if (isWeaponFamily(tree)) {
    const rewards = project.id === 'missile-3' ? [...project.rewards, aswVls] : project.rewards.filter(r => r !== aswVls)
    const family = project.id === 'torpedo-5' || project.id === 'missile-3' ? 'asw' as const : tree
    return { ...project, tree: family, rewards: rewards.map(reward => weaponLevels(reward, weaponEntry[tree])) }
  }
  if (project.tree === 'artillery') return { ...project, rewards: gunRewards(project.id, oldGuns) }
  if (project.tree === 'systems') return {
    ...project, rewards: project.rewards.map((r, slot) => oldBridges.includes(r) ? nationalBridges(r) : auxiliaryLevels(r, slot)),
  }
  throw new Error(`Unknown equipment family ${tree}`)
}), machinegunProject, ...engineProjects].map(project => ({
  ...project,
  cost: project.rewards.flatMap(r => r.levels).reduce((sum, level) => sum + level.cost, 0),
}))

export const fleetProjects = projectsFor(fleetFamilies)
const levels = equipmentProjects.flatMap(project => project.rewards.flatMap(r => r.levels))
const byId = new Map(levels.map(level => [level.id, level]))

export function equipmentPrerequisites(id: string): readonly string[] {
  if (Object.hasOwn(legacyAA, id)) return aaRequirements
  const milestones = auxiliaryMilestones.get(id)
  if (milestones) return milestones
  const item = byId.get(id) ?? fleetProjects.find(project => project.id === id)
  return item?.requires ? [item.requires] : []
}

export function hasLevel(ids: readonly string[], id: string): boolean {
  if (id === firstGun || byId.get(id)?.cost === 0 || ids.includes(id)) return true
  if (Object.hasOwn(legacyAA, id)) return aaRequirements.every(required => hasLevel(ids, required))
  const alternatives = bridgeGates.get(id)
  return alternatives ? alternatives.some(base => hasLevel(ids, base))
    : !!byId.get(id)?.legacy.some(old => ids.includes(old))
}

function legacyOpen(ids: readonly string[], requires: string | null) {
  if (!requires || ids.includes(requires)) return true
  const parent = originalProjects.find(item => item.id === requires)!
  return parent.rewards.filter(r => ids.includes(r.id)).length >= 2
}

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
  // Saves from the free-launcher period contain the paid successor alone.
  if (ids.has('part.weapon.weapon.missile.asw.rocket')) ids.add(rocketDepth)
  const valid: string[] = []
  for (const project of originalProjects) {
    if (!legacyOpen(valid, project.requires)) continue
    // A legacy ID includes every reward. Discard redundant individual entries.
    if (ids.has(project.id)) valid.push(project.id)
    else for (const reward of project.rewards) if (ids.has(reward.id)) valid.push(reward.id)
  }
  // Validate old gun purchases under their original rules before granting either axis.
  for (const level of oldGuns) {
    if (!ids.has(level.id) || level.legacy.some(id => valid.includes(id))) continue
    const parent = oldGuns.find(l => l.id === level.requires)
    if (!parent || valid.includes(parent.id) || parent.legacy.some(id => valid.includes(id))) valid.push(level.id)
  }
  // Preserve valid purchases from the old combined front/rear upgrade tracks.
  for (const reward of oldBridges) {
    for (const level of reward.levels) {
      if (!ids.has(level.id) || level.legacy.some(id => valid.includes(id))) continue
      if (!level.requires || valid.includes(level.requires) || hasLevel(valid, level.requires)) valid.push(level.id)
    }
  }
  // Earlier bundled purchases can coexist with individually purchased bridges and models.
  const pending = new Set([...oldBundles, ...levels].filter(level => ids.has(level.id)))
  let previousSize = -1
  while (pending.size && previousSize !== pending.size) {
    previousSize = pending.size
    for (const level of pending) {
      if (level.legacy.some(old => valid.includes(old))) {
        pending.delete(level)
        continue
      }
      const milestones = auxiliaryMilestones.get(level.id)
      if (milestones) {
        // Older saves only needed the original branch's first model.
        const oldGate = auxiliaryEntry(level.id).gate
        if (!milestones.every(id => hasLevel(valid, id)) && !(oldGate && hasLevel(valid, oldGate))) continue
      } else if (level.requires && !hasLevel(valid, level.requires)) {
        const prior = oldBundles.find(old => old.id === level.requires)
        if (!prior?.legacy.some(old => valid.includes(old))) continue
      }
      valid.push(level.id)
      pending.delete(level)
    }
  }
  // Preserve separately paid AA variants from saves predating the weapon unlock.
  for (const [id, requires] of Object.entries(legacyAA)) {
    if (ids.has(id) && hasLevel(valid, requires)) valid.push(id)
  }
  for (const { id, requires } of fleetProjects) {
    if (ids.has(id) && (!requires || valid.includes(requires))) valid.push(id)
  }
  return valid
}

export function developEquipment(p: CampaignProgress, id: string): CampaignProgress {
  const purchase = byId.get(id) ?? fleetProjects.find(item => item.id === id)
  if (!purchase || hasLevel(p.equipment, id) || p.credits < purchase.cost ||
    !equipmentPrerequisites(id).every(required => hasLevel(p.equipment, required))) return p
  return { ...p, credits: p.credits - purchase.cost, equipment: [...p.equipment, id] }
}
