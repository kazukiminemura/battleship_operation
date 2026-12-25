import { expect, it } from 'vitest'
import { newCareer, sortieStage } from '../../src/game/campaign/career'
import { initialProgress, outfitFleet, type CampaignProgress } from '../../src/game/campaign/progress'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { combatStep } from '../../src/game/simulation/combat'
import { initialControl, weaponFault } from '../../src/game/simulation/damage-control'
import { createRngStreams } from '../../src/game/simulation/random'

it('unlocks the reef channel after one lap and allows a fleet to clear it', () => {
  const p: CampaignProgress = { ...initialProgress(), career: { ...newCareer(), difficulty: 'night' },
    escorts: ['guard', 'torpedo', 'aa'] }
  expect(sortieStage(p, 1)).toBe(STATIC_DATA.stages[0])
  p.laps = 1
  const sea = sortieStage(p, 1)
  expect(sea.mapObstacles.filter(o => o.id.startsWith('night.reef.'))).toHaveLength(2)
  let state = outfitFleet(createInitialState('battleship', sea), p)
  expect(state.weather).toBe('night')
  const rng = createRngStreams(1704)
  for (let n = 0; n < 4100 && state.missionResult === 'none'; n++) {
    state = combatStep(state, [], rng, STATIC_DATA)
  }
  expect(state.missionResult).toBe('completed')
}, 20000)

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
