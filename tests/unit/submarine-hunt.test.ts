import { expect, it, vi } from 'vitest'
import { sortieStage } from '../../src/game/campaign/career'
import { initialProgress, outfitFleet, settleMission } from '../../src/game/campaign/progress'
import { loadProgress } from '../../src/game/campaign/storage'
import { beginExtraction, missionProgress } from '../../src/game/simulation/mission'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { combatStep } from '../../src/game/simulation/combat'
import { stepDetection } from '../../src/game/simulation/detection'
import { createRngStreams } from '../../src/game/simulation/random'
import { missionObjective } from '../../src/game/ui/battle-orders'
import { isShip } from '../../src/game/simulation/types'

const campaign = { ...initialProgress(), stage: 4, unlocked: 4 }

it('resumes the original chart of legacy hunts and defaults unknown levels to normal', () => {
  const old = { stage: 2, unlocked: 6, huntReturnStage: 4, huntBest: 550, gameLevel: 'unknown' }
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(old) })
  try {
    expect(loadProgress()).toMatchObject({ stage: 4, unlocked: 6, huntBest: 550, gameLevel: 'normal' })
  } finally {
    vi.unstubAllGlobals()
  }
})

it('requires both submarines regardless of escorts and coastal facilities', () => {
  const state = createInitialState('destroyer', 4)
  state.entryPath = []
  const targets = [...state.entities.values()].filter(isShip).filter(e => e.templateId === 'hull.enemy.submarine')
  expect(targets).toHaveLength(2)
  for (const e of state.entities.values()) {
    if ((isShip(e) && e.team === 'enemy' && !targets.includes(e)) || e.kind === 'building') e.destroyed = true
  }
  expect(missionProgress(state)).toMatchObject({ ships: 2, sunk: 0 })
  targets[0]!.destroyed = true
  expect(beginExtraction(state).extraction).toBeUndefined()
  targets[1]!.destroyed = true
  expect(beginExtraction(state).extraction).toBeDefined()
})

it('shows the dive cycle and loses then recovers visual contact without sonar', () => {
  const p = campaign
  const state = createInitialState('destroyer', sortieStage(p, p.stage))
  state.entryPath = []
  const ships = [...state.entities.values()].filter(isShip).filter(e => e.templateId === 'hull.enemy.submarine')
  expect(ships).toHaveLength(2)
  for (const tick of [0, 240, 360]) {
    const seen = stepDetection({ ...state, tick })
    expect(missionObjective(seen)).toContain(tick === 240 ? '潜航中' : '浮上中')
    expect(seen.detectedByPlayer.has(ships[0]!.id)).toBe(tick !== 240)
  }
})

it('lets an unmodified destroyer hunt and extract to unlock stage five', () => {
  const p = campaign
  const rng = createRngStreams(42)
  let state = outfitFleet(createInitialState('destroyer', sortieStage(p, p.stage)), p)
  while (state.tick < 3600 && state.missionResult === 'none') {
    state = combatStep(state, [], rng, STATIC_DATA)
  }
  expect(state.missionResult).toBe('completed')
  expect(state.extraction).toBeDefined()
  const result = settleMission(p, state)!
  expect(result.progress).toMatchObject({ stage: 5, unlocked: 5, laps: 0 })
  expect(result.progress.credits).toBeGreaterThan(campaign.credits)
  expect(result.progress.career?.enemies).toContain('hull.enemy.submarine')
  expect(settleMission(result.progress, state)).toBeUndefined()
}, 30000)
