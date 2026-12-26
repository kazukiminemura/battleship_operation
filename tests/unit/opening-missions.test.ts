import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { beginExtraction, evaluateMission, evaluateObjective, missionProgress } from '../../src/game/simulation/mission'
import { missionObjective } from '../../src/game/ui/battle-orders'
import { masteryReward } from '../../src/game/campaign/mastery'

it.each([
  [1, '小型船撃破', ['boat', 'boat', 'boat', 'patrol', 'patrol']],
  [2, '駆逐艦撃破', ['destroyer', 'destroyer', 'destroyer']],
  [3, '輸送船撃破', ['transport', 'transport', 'transport']],
] as const)('requires just the designated ships on stage %i', (stage, label, roles) => {
  const state = createInitialState('destroyer', stage)
  const targets = [...state.entities.values()].filter(e => e.kind === 'ship' && e.team === 'enemy'
    && (stage !== 3 || e.templateId === 'hull.enemy.transport'))
  expect(targets.map(e => e.id.split('.')[2])).toEqual(roles)
  for (const [i, target] of targets.entries()) {
    expect(evaluateObjective(state)).toBe('none')
    expect(missionObjective(state)).toContain(label)
    expect(missionProgress(state)).toMatchObject({ sunk: i, ships: roles.length })
    Object.assign(target, { hp: 0, destroyed: true })
  }
  expect(evaluateObjective(state)).toBe('completed')
  const leaving = beginExtraction(state)
  expect(evaluateMission(leaving)).toBe('none')
  expect(masteryReward(leaving)).toBe(0)
  const player = leaving.entities.get('ship.player')
  if (player?.kind !== 'ship' || !leaving.extraction) throw new Error('Missing extraction')
  player.pos = { ...leaving.extraction.target }
  leaving.missionResult = evaluateMission(leaving)
  expect(masteryReward(leaving)).toBeGreaterThan(0)
})

it('does not grant victory for sinking only escorts or repeat opening goals on the return voyage', () => {
  const state = createInitialState('destroyer', 3)
  for (const e of state.entities.values()) {
    if (e.kind === 'ship' && e.templateId === 'hull.enemy.destroyer.basic') e.destroyed = true
  }
  expect(evaluateObjective(state)).toBe('none')
  expect(missionProgress(state).sunk).toBe(0)
  for (const stage of [31, 32, 33]) expect(createInitialState('destroyer', stage).opening).toBeUndefined()
})
