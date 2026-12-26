import { enemyFormation, enemyLabel } from '../data/enemy-formation'
import type { StageDefinition } from '../data/masterdata'

export function enemyRoster(stage: StageDefinition) {
  const rows = enemyFormation(stage).filter(e => e.count > 0).map(({ templateId, count }) => ({
    label: enemyLabel(stage.stage, templateId), count, boss: false,
  }))
  if (stage.boss) rows.push({ label: stage.flagshipGoal ? '敵旗艦' : '超兵器', count: 1, boss: true })
  return rows
}

export function fleetLines(stage: StageDefinition) {
  const entries = enemyRoster(stage).map(e => `${e.label}×${e.count}`)
  const lines: string[] = []
  for (let i = 0; i < entries.length; i += 2) lines.push(entries.slice(i, i + 2).join('　'))
  return lines
}
