import { expect, it } from 'vitest'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { CHART_SCALE, chartPoint } from '../../src/game/data/sea-scale'
import { generateAutoPilotCommands } from '../../src/game/simulation/ai'
import { coastalWaypoint } from '../../src/game/simulation/coastal-route'
import { applyMoveCommand, applyRotateCommand, applyStopCommand, stepMovementAndCollisions } from '../../src/game/simulation/movement'
import { firstShoreImpact, hullTouchesLand } from '../../src/game/simulation/shore-contact'
import type { ShipEntity } from '../../src/game/simulation/types'

it('chooses the same water waypoint after another destination and leaves open channels alone', () => {
  const islands = [{ id: 'reef', x: 4200, y: 5000, rx: 800, ry: 1200 }]
  const from = { x: 2600, y: 5000, z: 0 }
  const target = { x: 6000, y: 5000, z: 0 }
  const point = coastalWaypoint(from, target, islands)
  expect(firstShoreImpact(from, point, islands)).toBeUndefined()
  expect(coastalWaypoint(from, point, islands)).toEqual(point)
  coastalWaypoint(from, { ...target, y: 5600 }, islands)
  expect(coastalWaypoint(from, target, islands)).toEqual(point)
})

it('sails around the eastern cape to the stage 54 defense station with time to hold it', () => {
  let s = createInitialState('battleship', 54)
  let ship = s.entities.get('ship.player') as ShipEntity
  const { origin } = STATIC_DATA.stages[53]!
  ship = { ...ship, pos: { ...chartPoint(origin, 16280, 7120), z: 0 }, speed: 1.789, maxSpeed: 1.789, angle: 2.36 }
  s.entities = new Map([[ship.id, ship]])
  const target = { ...chartPoint(origin, 8000, 4000), z: 0 }
  s.operation = { kind: 'defend', target, ticks: 0 }
  // A 35 km direct leg alone takes 440 seconds without passage acceleration.
  // Keep the original detour allowance at the uncompressed chart scale.
  for (s.tick = 1; s.tick <= 185 * CHART_SCALE * 30; s.tick++) {
    for (const cmd of generateAutoPilotCommands(s)) {
      ship = cmd.type === 'stop' ? applyStopCommand(ship) : applyMoveCommand(applyRotateCommand(ship, cmd), cmd)
    }
    s.entities.set(ship.id, ship)
    s = stepMovementAndCollisions(s)
    ship = s.entities.get(ship.id) as ShipEntity
    if (hullTouchesLand(ship, ship.pos.x, ship.pos.y, s.mapObstacles)) throw Error('Grounded at ' + s.tick)
    if (Math.hypot(target.x - ship.pos.x, target.y - ship.pos.y) <= 900) return
  }
  throw Error('Did not reach defense station in time')
})
