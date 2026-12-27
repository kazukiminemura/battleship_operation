import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { generateAiCommands } from '../../src/game/simulation/ai'
import { initialControl } from '../../src/game/simulation/damage-control'
import { FLAGSHIP_ID } from '../../src/game/simulation/mission'
import { createRngStreams } from '../../src/game/simulation/random'
import { TICKS_PER_SECOND } from '../../src/game/simulation/ticker'
import type { ShipEntity } from '../../src/game/simulation/types'

function engagement(stage: number, flagship = false) {
  const state = createInitialState('battleship', flagship ? 60 : 11)
  const player = state.entities.get('ship.player') as ShipEntity
  const enemy = state.entities.get(flagship ? FLAGSHIP_ID : 'ship.enemy.destroyer.03') as ShipEntity
  state.stage = stage
  state.entities = new Map([[player.id, player], [enemy.id, enemy]])
  state.mapObstacles = []
  state.weather = 'clear'
  player.pos = { x: 5000, y: 5000, z: 0 }
  enemy.pos = { x: 4200, y: 5000, z: 0 }
  const aim = (vy: number) => {
    player.vel = { x: 0, y: vy, z: 0 }
    return generateAiCommands(state, createRngStreams(32).ai)
      .find(c => c.type === 'fire.slot' && c.value === 0)?.target
  }
  return { aim, player }
}

it('increases destroyer lead chapter by chapter only on the return voyage', () => {
  const lead = [30, 31, 41, 51].map(stage => {
    const { aim } = engagement(stage)
    // Same seed and distance cancel gunnery scatter.
    return aim(3)!.y - aim(0)!.y
  })
  expect(lead[0]).toBe(0)
  expect(lead[1]).toBeGreaterThan(0)
  expect(lead[2]).toBeGreaterThan(lead[1]!)
  expect(lead[3]).toBeGreaterThan(lead[2]!)
})

it('leads a crossing flagship target equally under both controls and loses contact in smoke', () => {
  const { aim, player } = engagement(60, true)
  player.autoPilot = true
  const crossing = aim(3)!
  // A perpendicular intercept requires 800 m of forward travel at twice the L/45 muzzle velocity.
  const flight = 800 / Math.sqrt((1600 / TICKS_PER_SECOND) ** 2 - 3 ** 2)
  expect(crossing.y - aim(0)!.y).toBeCloseTo(3 * flight, 4)
  player.autoPilot = false
  expect(aim(3)).toEqual(crossing)
  expect(aim(-3)!.y).toBeLessThan(aim(0)!.y)
  player.damageControl = { ...initialControl(), smoke: 1 }
  expect(aim(3)).toBeUndefined()
})
