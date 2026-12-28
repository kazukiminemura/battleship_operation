import { systemRatings } from '../../src/game/data/system-ratings'
import { withTurretGeometry } from '../../src/game/rendering/turret-geometry'
import { getVeteranLoadout } from './veteran-loadout'
import { expect, it, vi } from 'vitest'
import { loadProgress, saveProgress } from '../../src/game/campaign/storage'
import { newCareer, sortieStage } from '../../src/game/campaign/career'
import { initialProgress, outfitFleet, type CampaignProgress } from '../../src/game/campaign/progress'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { combatStep } from '../../src/game/simulation/combat'
import { initialControl, weaponFault } from '../../src/game/simulation/damage-control'
import { TICKS_PER_SECOND as TPS } from '../../src/game/simulation/ticker'
import { createRngStreams } from '../../src/game/simulation/random'

it('unlocks the reef channel after one lap and allows a fleet to clear it', () => {
  const p: CampaignProgress = { ...initialProgress(), career: { ...newCareer(), difficulty: 'night' },
    escorts: ['guard', 'torpedo', 'aa'] }
  const regular = sortieStage(p, 1)
  expect(regular.name).toBe(STATIC_DATA.stages[0]!.name)
  expect(regular.mapObstacles).toEqual(STATIC_DATA.stages[0]!.mapObstacles)
  expect(regular.approachRoute).toBe('standard')
  p.laps = 1
  const sea = sortieStage(p, 1)
  expect(sea.mapObstacles.filter(o => o.id.startsWith('night.reef.'))).toHaveLength(2)
  // The night search must succeed with the same firing obstructions as in battle.
  let state = withTurretGeometry(outfitFleet(createInitialState('battleship', sea, getVeteranLoadout('battleship')), p))
  const flagship = state.entities.get('ship.player')
  if (flagship?.kind !== 'ship') throw new Error('missing flagship')
  flagship.systems = systemRatings([{ partId: 'part.aux.radar' }])
  expect(state.weather).toBe('night')
  const rng = createRngStreams(1704)
  // Keep the night search with the starter radar separate from the extraction budget.
  for (let n = 0; n < 900 * TPS && !state.extraction && state.missionResult === 'none'; n++) {
    state = combatStep(state, [], rng, STATIC_DATA)
  }
  expect(state.extraction).toBeDefined()
  expect(state.missionResult).toBe('none')
  for (let i = 0; i < 120 * TPS && state.missionResult === 'none'; i++) {
    state = combatStep(state, [], rng, STATIC_DATA)
  }
  expect(state.missionResult).toBe('completed')
}, 40000)

it('distinguishes disabled and partially operational mounts from jamming', () => {
  const ship = createInitialState().entities.get('ship.player')
  if (ship?.kind !== 'ship') throw new Error('missing flagship')
  const weapon = ship.weapons[0]!
  weapon.mounts = [weapon, weapon].map(w => ({ mount: w.mount, barrels: 1, firingArc: w.firingArc }))
  const control = initialControl()
  ship.damageControl = control
  expect(weaponFault(ship, 0)).toBe('')
  control.guns['0:0'] = 5
  expect(weaponFault(ship, 0)).toBe('稼働 1/2')
  control.guns['0:1'] = 2
  expect(weaponFault(ship, 0)).toBe('砲停止')
  control.jam = 1
  expect(weaponFault(ship, 0)).toBe('妨害中')
})

it('restores the selected entry route and defaults old or invalid saves to standard', () => {
  let saved = '{}'
  vi.stubGlobal('localStorage', { getItem: () => saved, setItem: (_: string, value: string) => { saved = value } })
  try {
    for (const invalid of [undefined, 'blocked', 0, ['flank']]) {
      saved = JSON.stringify({ approach: invalid })
      expect(sortieStage(loadProgress(), 1).approachRoute).toBe('standard')
    }
    for (const approach of ['flank', 'direct', 'standard'] as const) {
      const p = { ...initialProgress(), approach, laps: 1, career: { ...newCareer(), difficulty: 'night' as const } }
      expect(saveProgress(p)).toBe(true)
      const restored = loadProgress()
      expect(restored.approach).toBe(approach)
      const stage = sortieStage(restored, 1)
      expect(stage.approachRoute).toBe(approach)
      expect(stage.weather).toBe('night')
      expect(stage.entryPath?.at(-1)).toEqual({ x: 41_440, y: 57_860 })
    }
  } finally {
    vi.unstubAllGlobals()
  }
})
