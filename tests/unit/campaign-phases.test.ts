import { expect, it } from 'vitest'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { campaignPhases, phaseFor } from '../../src/game/data/campaign-phases'
import { evaluateMission, FLAGSHIP_ID } from '../../src/game/simulation/mission'
import { initialProgress, settleMission } from '../../src/game/campaign/progress'

function sink(state: ReturnType<typeof createInitialState>, id: string) {
  const ship = state.entities.get(id)
  if (ship?.kind !== 'ship') throw new Error('Missing ship ' + id)
  ship.destroyed = true
}

it('plays three consecutive ten-stage operations before starting a new lap', () => {
  let progress = initialProgress()
  expect(campaignPhases).toHaveLength(3)
  for (const { stage } of STATIC_DATA.stages) {
    expect(progress.stage).toBe(stage)
    expect(progress.laps).toBe(0)
    expect(phaseFor(stage).number).toBe(Math.ceil(stage / 10))
    const state = createInitialState('destroyer', stage)
    expect(evaluateMission(state)).toBe('none')
    if (stage >= 11 && stage < 20) {
      const sites = [...state.entities.values()].filter(e => e.kind === 'building')
      const required = Math.ceil(sites.length * state.facilityGoal! / 100)
      for (const site of sites.slice(0, required - 1)) site.destroyed = true
      expect(evaluateMission(state)).toBe('none')
      sites[required - 1]!.destroyed = true
    } else if (stage > 20 && stage < 30) {
      expect(state.flagshipGoal).toBe(true)
      sink(state, FLAGSHIP_ID)
    } else {
      if (stage % 10 === 0) {
        sink(state, FLAGSHIP_ID)
        expect(evaluateMission(state)).toBe('none')
      }
      for (const e of state.entities.values()) {
        if (e.kind === 'ship' && e.team === 'enemy') e.destroyed = true
      }
    }
    state.missionResult = evaluateMission(state)
    expect(state.missionResult).toBe('completed')
    progress = settleMission(progress, state)!.progress
  }
  expect(progress).toMatchObject({ stage: 1, unlocked: 30, laps: 1 })
})

it('requires the marked flagship and prioritizes player loss on a simultaneous sinking', () => {
  const state = createInitialState('destroyer', 21)
  for (const e of state.entities.values()) {
    if (e.kind === 'ship' && e.team === 'enemy' && e.id !== FLAGSHIP_ID) e.destroyed = true
  }
  expect(evaluateMission(state)).toBe('none')
  sink(state, FLAGSHIP_ID)
  sink(state, 'ship.player')
  expect(evaluateMission(state)).toBe('failed')
})
