import { enemyClasses } from './enemy-classes'
export { enemyClasses, enemyGrade, enemyLabel } from './enemy-classes'
import type { StageDefinition } from './masterdata'

export type Opening = 'boats' | 'destroyers' | 'convoy' | 'submarines'
export const openingOrders = {
  submarines: '潜水艦撃破',
  boats: '小型船撃破',
  destroyers: '駆逐艦撃破',
  convoy: '輸送船撃破',
}

export function isOpeningTarget(opening: Opening | undefined, templateId: string) {
  if (opening === 'convoy') return templateId === 'hull.enemy.transport'
  if (opening === 'submarines') return templateId === 'hull.enemy.submarine'
  return true
}

export function openingBrief(opening: Opening) {
  if (opening === 'submarines') return '潜水艦2隻を撃沈し、離脱地点へ向かえ。'
  const instruction = opening === 'convoy' ? '輸送船3隻を沈めよ。護衛の撃沈は任意。'
    : opening === 'boats' ? '高速ボート3隻と哨戒艇2隻を沈めよ。' : '敵駆逐艦3隻を沈めよ。'
  return `${openingOrders[opening]}。${instruction}`
}

export function enemyFormation(stage: StageDefinition) {
  if (stage.opening === 'boats') return [
    { role: 'boat', templateId: 'hull.enemy.boat', label: '高速ボート', count: 3 },
    { role: 'patrol', templateId: 'hull.enemy.patrol', label: '哨戒艇', count: 2 },
  ]
  const { stage: n } = stage
  const formation = [
    { role: 'destroyer', templateId: 'hull.enemy.destroyer.basic', label: '駆逐艦', count: stage.destroyers },
    stage.opening === 'convoy'
      ? { role: 'transport', templateId: 'hull.enemy.transport', label: '輸送船', count: 3 }
      : { role: 'cruiser', templateId: 'hull.cruiser.basic', label: '巡洋艦', count: stage.cruisers },
  ]
  if (stage.opening && stage.opening !== 'submarines') return formation

  // Keep the patrol size, approach coordinates and the separate boss slot intact.
  // New types lead their group on debut. Older variants rotate back into service.
  type Entry = typeof enemyClasses[number]
  const available = (group: Entry['group']) => enemyClasses.filter(item => item.group === group && item.rotationStart <= n)
  function replace(slot: 0 | 1, entry: Entry | undefined, requested = 1) {
    const base = formation[slot]
    if (!base) return
    const count = Math.min(requested, base.count - 1)
    if (!entry || count <= 0) return
    base.count -= count
    const { role, label, templateId } = entry
    formation.push({ role, label, templateId, count })
  }
  function rotate(entries: Entry[]) {
    const latest = entries.at(-1)
    if (!latest || latest.rotationStart === n || n % 3 === 0) return latest
    return entries[n % entries.length]
  }
  const screen = available('screen')
  const line = available('line')
  const air = available('air')
  replace(0, rotate(screen), n < 11 ? 1 : n < 31 ? 2 : 3)
  replace(1, line.at(-1))
  if (n >= 17) replace(1, rotate(line.slice(0, -1)))
  // Reserve the air slot for a newly upgraded carrier before rotating older hulls.
  const upgrade = air.find(entry => entry.stages.some(stage => stage === n))
  if (air.length) replace(1, upgrade ?? rotate(air))
  const specialists = available('specialist')
  if (specialists.length) {
    const first = specialists.at(-1)?.rotationStart === n ? specialists.length - 1 : n % specialists.length
    replace(0, specialists[first])
    if (n >= 40) replace(0, specialists[(first + 1) % specialists.length])
  }
  if (stage.opening === 'submarines') {
    replace(0, enemyClasses.find(e => e.role === 'submarine'), 2)
  }
  return formation
}
