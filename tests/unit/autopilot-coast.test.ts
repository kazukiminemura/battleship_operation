import { expect, it } from 'vitest'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { combatStep } from '../../src/game/simulation/combat'
import { createRngStreams } from '../../src/game/simulation/random'
import { generateAutoPilotCommands } from '../../src/game/simulation/ai'
import { applyMoveCommand, applyRotateCommand, stepMovementAndCollisions } from '../../src/game/simulation/movement'
import { shipContactDimensions } from '../../src/game/simulation/ship-contact'
import { courseBlocked, hullTouchesLand } from '../../src/game/simulation/shore-contact'
import type { ShipEntity } from '../../src/game/simulation/types'

it.each(['destroyer', 'cruiser', 'battleship'] as const)('backs the %s away from a narrow pier and passes it', type => {
  let state = createInitialState(type)
  let ship = state.entities.get('ship.player') as ShipEntity
  ship.pos = { x: 3000, y: 5000, z: 0 }
  ship.angle = 0
  const target = { ...ship, team: 'enemy' as const, id: 'target', pos: { x: 7500, y: 5000, z: 0 }, targetSpeed: 0 }
  state.entities = new Map([[ship.id, ship], [target.id, target]])
  state.detectedByPlayer.add(target.id)
  const x = ship.pos.x + shipContactDimensions(ship).length / 2 + 3.01
  state.mapObstacles = [{
    id: 'pier', x: x + 6, y: 5000, rx: 6, ry: 400,
    points: [{ x, y: 4600 }, { x: x + 12, y: 4600 }, { x: x + 12, y: 5400 }, { x, y: 5400 }],
  }]
  expect(courseBlocked(ship, 0, 50, state.mapObstacles)).toBe(true)
  expect(generateAutoPilotCommands(state)).toContainEqual(expect.objectContaining({ type: 'move', value: -.3 * ship.maxSpeed }))
  for (let i = 0; i < 2400; i++) {
    state.tick++
    for (const command of generateAutoPilotCommands(state)) {
      ship = applyRotateCommand(applyMoveCommand(ship, command), command)
    }
    state.entities.set(ship.id, ship)
    state = stepMovementAndCollisions(state)
    ship = state.entities.get(ship.id) as ShipEntity
    expect(hullTouchesLand(ship, ship.pos.x, ship.pos.y, state.mapObstacles)).toBe(false)
    if (Math.hypot(ship.pos.x - target.pos.x, ship.pos.y - target.pos.y) < 750) return
  }
  throw new Error('Autopilot never reached the far side of the pier')
})

it('does not stall against the coast during the stage 15 battleship approach', () => {
  let state = createInitialState('battleship', 15)
  const rng = createRngStreams(12345)
  let stopped = 0
  for (let i = 0; i < 1500 && state.missionResult === 'none'; i++) {
    state = combatStep(state, [], rng, STATIC_DATA)
    const ship = state.entities.get('ship.player') as ShipEntity
    stopped = Math.abs(ship.speed) < .25 && courseBlocked(ship, ship.angle, 50, state.mapObstacles) ? stopped + 1 : 0
    if (stopped >= 90) throw new Error('Grounded for three seconds at tick ' + state.tick)
  }
}, 15000)
