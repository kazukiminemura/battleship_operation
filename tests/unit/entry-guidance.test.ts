import { expect, it } from 'vitest'
import { masteryReward } from '../../src/game/campaign/mastery'
import { createInitialState } from '../../src/game/data/masterdata'
import { operationBounds } from '../../src/game/rendering/operation-bounds'
import { prepareOperation } from '../../src/game/simulation/operations'
import { TICKS_PER_SECOND as TPS } from '../../src/game/simulation/ticker'
import { missionObjective } from '../../src/game/ui/battle-orders'

it('keeps briefing markers and replaces battle objectives only during approach', () => {
  const entering = prepareOperation({
    ...createInitialState('destroyer', 9), tick: 1, approachRoute: 'flank',
    entryPath: [{ x: 12000, y: 9600 }, { x: 13000, y: 9600 }],
  }, [])
  expect(missionObjective(entering)).toMatch(/任務開始前.*迂回/)
  expect(operationBounds(entering, 'briefing')).toContainEqual(expect.objectContaining({ label: '防衛' }))
  expect(operationBounds(entering, 'map')).toContainEqual(expect.objectContaining({ label: '防衛' }))
  for (const surface of ['battle', 'radar'] as const) {
    expect(operationBounds(entering, surface)).toEqual([])
    const started = { ...entering, entryPath: [], engagementTick: 12 }
    expect(operationBounds(started, surface)).toContainEqual(expect.objectContaining({ label: '防衛' }))
    expect(missionObjective(started)).toContain('防衛')
  }
})

it('uses elapsed combat time for special credit deadlines after an approach', () => {
  const state = prepareOperation({ ...createInitialState('battleship', 8), tick: 1 }, [])
  state.engagementTick = 45 * TPS
  state.tick = state.engagementTick + 60 * TPS
  state.operation!.outcome = 'completed'
  state.missionResult = 'completed'
  expect(masteryReward(state)).toBeGreaterThan(0)
  state.tick++
  expect(masteryReward(state)).toBe(0)
})
