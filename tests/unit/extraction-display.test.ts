import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { operationBounds } from '../../src/game/rendering/operation-bounds'
import { EXTRACTION_RADIUS } from '../../src/game/simulation/extraction'
import { beginExtraction } from '../../src/game/simulation/mission'
import { operationTarget, prepareOperation } from '../../src/game/simulation/operations'
import { missionObjective } from '../../src/game/ui/battle-orders'

it('replaces the defense zone with a single exit on every in-combat view', () => {
  const state = prepareOperation({ ...createInitialState('destroyer', 54), tick: 1 }, [])
  if (!state.operation) throw new Error('missing defense objective')
  state.operation.outcome = 'completed'
  const leaving = beginExtraction(state)
  expect(missionObjective(leaving)).toBe('目標達成・海域離脱')
  const target = leaving.extraction?.target
  expect(target).toBeDefined()
  expect(operationTarget(leaving)).toEqual(target)
  for (const surface of ['battle', 'radar', 'map'] as const) {
    expect(operationBounds(leaving, surface)).toEqual([{ pos: target, label: '離脱', radius: EXTRACTION_RADIUS }])
    expect(operationBounds({ ...leaving, missionResult: 'completed' }, surface)).toEqual([])
  }
  expect(missionObjective({ ...leaving, missionResult: 'completed' })).toBe('海域離脱完了')
  expect(missionObjective({ ...leaving, missionResult: 'failed' })).toBe('海域離脱失敗')
})
