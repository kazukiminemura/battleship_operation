import { expect, it } from 'vitest'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { campaignPhases, phaseFor } from '../../src/game/data/campaign-phases'
import { campaignMovies, movieAfterVictory } from '../../src/game/data/campaign-movies'
import { beginExtraction, evaluateMission, evaluateObjective, FLAGSHIP_ID } from '../../src/game/simulation/mission'
import { prepareOperation, requiresOperation, stepOperation } from '../../src/game/simulation/operations'
import { initialProgress, settleMission } from '../../src/game/campaign/progress'

it('connects each phase finale to the next opening chapter and leaves the ending to stage 60', () => {
  expect(campaignMovies.map(movie => movie.phase.first)).toEqual([1, 11, 21, 31, 41, 51])
  expect(campaignMovies.map(movie => movie.chapter.title)).toEqual([
    '途切れた定時便', '白紙の時刻表', '十隻の影', '四分遅れの朝', '波間の息', '帰港船団',
  ])
  for (const { stage } of STATIC_DATA.stages) {
    const movie = movieAfterVictory(stage)
    if ([10, 20, 30, 40, 50].includes(stage)) {
      expect(movie?.phase).toBe(phaseFor(stage + 1))
      expect(movie?.captions).toHaveLength(3)
    } else expect(movie).toBeUndefined()
  }
})

function sink(state: ReturnType<typeof createInitialState>, id: string) {
  const ship = state.entities.get(id)
  if (ship?.kind !== 'ship') throw new Error('Missing ship ' + id)
  ship.destroyed = true
}

it('plays six consecutive ten-stage operations before starting a new lap', () => {
  let progress = initialProgress()
  expect(campaignPhases).toHaveLength(6)
  for (const { stage } of STATIC_DATA.stages) {
    expect(progress.stage).toBe(stage)
    expect(progress.laps).toBe(0)
    expect(phaseFor(stage).number).toBe(Math.ceil(stage / 10))
    let state = prepareOperation({ ...createInitialState('destroyer', stage), tick: 1 }, [])
    expect(evaluateObjective(state)).toBe('none')
    if (stage >= 11 && stage <= 19) expect(state.facilityGoal).toBeGreaterThan(0)
    if (state.facilityGoal) {
      const sites = [...state.entities.values()].filter(e => e.kind === 'building')
      const required = Math.ceil(sites.length * state.facilityGoal / 100)
      for (const site of sites.slice(0, required - 1)) site.destroyed = true
      expect(evaluateObjective(state)).toBe('none')
      sites[required - 1]!.destroyed = true
    } else if ((stage > 20 && stage < 30) || [51, 58, 59].includes(stage)) {
      expect(state.flagshipGoal).toBe(true)
      sink(state, FLAGSHIP_ID)
    } else {
      if (stage % 10 === 0) {
        sink(state, FLAGSHIP_ID)
        expect(evaluateObjective(state)).toBe('none')
      }
      for (const e of state.entities.values()) {
        if (e.kind === 'ship' && e.team === 'enemy') e.destroyed = true
      }
    }
    if (requiresOperation(stage)) {
      expect(evaluateObjective(state)).toBe('none')
      const player = state.entities.get('ship.player')
      if (player?.kind !== 'ship' || !state.operation) throw new Error('Missing operation ' + stage)
      state = stepOperation(state)
      if (state.operation?.target) player.pos = { ...state.operation.target }
      for (let i = 0; i < 2000 && !state.operation?.outcome; i++) state = stepOperation(state)
    }
    expect(evaluateObjective(state)).toBe('completed')
    state = beginExtraction(state)
    const player = state.entities.get('ship.player')
    if (player?.kind !== 'ship' || !state.extraction) throw new Error(`Missing extraction on stage ${stage}`)
    expect(evaluateMission(state)).toBe('none')
    expect(settleMission(progress, state)).toBeUndefined()
    player.pos = { ...state.extraction.target }
    state.tick++
    state.missionResult = evaluateMission(state)
    expect(state.missionResult).toBe('completed')
    const settlement = settleMission(progress, state)
    if (!settlement) throw new Error(`No settlement on stage ${stage}`)
    expect(settlement.progress.credits).toBeGreaterThan(progress.credits)
    progress = settlement.progress
  }
  expect(progress).toMatchObject({ stage: 1, unlocked: 60, laps: 1 })
})

it('requires the marked flagship and prioritizes player loss on a simultaneous sinking', () => {
  const state = createInitialState('destroyer', 21)
  for (const e of state.entities.values()) {
    if (e.kind === 'ship' && e.team === 'enemy' && e.id !== FLAGSHIP_ID) e.destroyed = true
  }
  expect(evaluateObjective(state)).toBe('none')
  sink(state, FLAGSHIP_ID)
  sink(state, 'ship.player')
  expect(evaluateMission(state)).toBe('failed')
})
