import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { evaluateObjective, missionProgress } from '../../src/game/simulation/mission'
import { BattleSequence } from '../../src/game/ui/battle-sequence'

it.each([[8, 18], [12, 12]] as const)('stage %i accepts its facility quota with hostile ships still afloat', (stage, required) => {
  const state = createInitialState('battleship', stage)
  const sites = [...state.entities.values()].filter(e => e.kind === 'building')
  for (const b of sites.slice(0, required - 1)) Object.assign(b, { hp: 0, destroyed: true })
  expect(evaluateObjective(state)).toBe('none')
  Object.assign(sites[required - 1]!, { hp: 0, destroyed: true })
  expect(missionProgress(state).sunk).toBe(0)
  expect(evaluateObjective(state)).toBe('completed')
  Object.assign(state.entities.get('ship.player')!, { hp: 0, destroyed: true })
  expect(evaluateObjective(state)).toBe('failed')
})

it('keeps the fleet route open and requires it on patrol stages', () => {
  for (const stage of [1, 4, 8, 10]) {
    const state = createInitialState('cruiser', stage)
    for (const e of state.entities.values()) {
      if (stage === 1 && e.kind === 'building') e.destroyed = true
    }
    expect(evaluateObjective(state)).toBe('none')
    for (const e of state.entities.values()) if (e.kind === 'ship' && e.team === 'enemy') e.destroyed = true
    expect(evaluateObjective(state)).toBe('completed')
  }
})

it('animates the last hit without replaying events or adding simulation time', () => {
  const sequence = new BattleSequence()
  const state = createInitialState()
  state.missionResult = 'completed'
  state.eventLog = [{ tick: 0, type: 'mission.completed' }]
  sequence.start(false)
  expect(sequence.cameraScale).toBeGreaterThan(1)
  for (let i = 0; i < 45; i++) sequence.step()
  expect(sequence.cameraScale).toBe(1)
  expect(sequence.active).toBe(false)
  sequence.finish()
  for (let i = 0; i < 89; i++) sequence.step()
  expect(sequence.frame(state)).toMatchObject({ tick: 89, eventLog: [] })
  expect(sequence.resultsReady).toBe(false)
  sequence.step()
  expect(sequence.resultsReady).toBe(true)
  expect(state.tick).toBe(0)
  expect(state.eventLog).toHaveLength(1)
  sequence.start(true)
  expect(sequence.resultsReady).toBe(false)
  expect(sequence.active).toBe(false)
  sequence.start(false)
  sequence.step(true)
  expect(sequence.frame(state)).toBe(state)
})
