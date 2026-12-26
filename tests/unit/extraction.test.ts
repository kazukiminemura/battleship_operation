import { expect, it } from 'vitest'
import { initialProgress, settleMission } from '../../src/game/campaign/progress'
import { masteryReward, masteryValue } from '../../src/game/campaign/mastery'
import { createDebugState, createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { combatStep } from '../../src/game/simulation/combat'
import { EXTRACTION_RADIUS } from '../../src/game/simulation/extraction'
import { beginExtraction, evaluateMission } from '../../src/game/simulation/mission'
import { operationTarget, stepOperation } from '../../src/game/simulation/operations'
import { createRngStreams } from '../../src/game/simulation/random'
import { TICKS_PER_SECOND } from '../../src/game/simulation/ticker'
import type { CombatState } from '../../src/game/simulation/types'

function player(state: CombatState) {
  const ship = state.entities.get('ship.player')
  if (ship?.kind !== 'ship') throw new Error('Missing player')
  return ship
}

function sinkPatrol(state: CombatState) {
  for (const e of state.entities.values()) {
    if (e.kind === 'ship' && e.team === 'enemy') Object.assign(e, { destroyed: true, hp: 0 })
  }
  return state
}

it('retains manual control and pays only on entry into the exit circle', () => {
  const rng = createRngStreams(913)
  const initial = sinkPatrol(createInitialState())
  const state = combatStep(initial, [{ type: 'stop', actorId: 'ship.player', tick: 1 }], rng, STATIC_DATA)
  expect(state.missionResult).toBe('none')
  expect(state.eventLog.some(e => e.type === 'mission.completed')).toBe(false)
  expect(settleMission(initialProgress(), state)).toBeUndefined()
  expect(player(state).autoPilot).toBe(false)
  const target = operationTarget(state)
  if (!target) throw new Error('Missing exit')
  const waiting = combatStep(state, [], rng, STATIC_DATA)
  expect(waiting.extraction).toEqual(state.extraction)
  expect(player(waiting).autoPilot).toBe(false)
  player(waiting).pos = { ...target, x: target.x + EXTRACTION_RADIUS + .1 }
  expect(evaluateMission(waiting)).toBe('none')
  player(waiting).pos.x = target.x + EXTRACTION_RADIUS
  expect(evaluateMission(waiting)).toBe('completed')
  player(waiting).pos = { ...target }
  waiting.tick = 90 * TICKS_PER_SECOND
  const done = combatStep(waiting, [], rng, STATIC_DATA)
  expect(done.missionResult).toBe('completed')
  expect(done.eventLog.filter(e => e.type === 'mission.completed')).toHaveLength(1)
  expect(masteryReward(done)).toBe(masteryValue(1))
  expect(settleMission(initialProgress(), done)?.progress.stage).toBe(2)
  expect(combatStep(done, [], rng, STATIC_DATA)).toBe(done)
})

it('locks a completed escort order but still fails if the flagship sinks at the exit', () => {
  const start = createInitialState('destroyer', 5)
  start.operation = { kind: 'escort', ticks: 900, outcome: 'completed' }
  const state = beginExtraction(start)
  if (!state.extraction) throw new Error('Missing exit')
  expect(stepOperation(state)).toBe(state)
  expect(evaluateMission(state)).toBe('none')
  Object.assign(player(state), { pos: state.extraction.target, hp: 0, destroyed: true })
  expect(evaluateMission(state)).toBe('failed')
  expect(settleMission({ ...initialProgress(), stage: 5, unlocked: 5 },
    { ...state, missionResult: 'failed' })?.progress.stage).toBe(5)
})

it('leaves the non-campaign debug battle independent of extraction', () => {
  const state = sinkPatrol(createDebugState('destroyer'))
  expect(beginExtraction(state)).toBe(state)
  expect(evaluateMission(state)).toBe('completed')
})
