import { expect, it } from 'vitest'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { generateAutoPilotCommands } from '../../src/game/simulation/ai'
import { EXTRACTION_RADIUS, extractionTarget } from '../../src/game/simulation/extraction'
import { applyMoveCommand, applyRotateCommand, applyStopCommand, stepMovement, WORLD_SIZE } from '../../src/game/simulation/movement'
import { courseBlocked, hullTouchesLand } from '../../src/game/simulation/shore-contact'
import type { CombatState, ShipEntity } from '../../src/game/simulation/types'

function sailToStation(state: CombatState, maxTicks = 1800) {
  let player = state.entities.get('ship.player') as ShipEntity
  state.entities = new Map([[player.id, player]])
  const target = extractionTarget(state, player)
  expect(target).toEqual(extractionTarget(state, player))
  const distance = () => Math.hypot(target.x - player.pos.x, target.y - player.pos.y)
  expect(distance()).toBeGreaterThan(EXTRACTION_RADIUS)
  expect(hullTouchesLand(player, target.x, target.y, state.mapObstacles)).toBe(false)
  for (const coord of [target.x, target.y]) {
    expect(coord).toBeGreaterThanOrEqual(EXTRACTION_RADIUS)
    expect(coord).toBeLessThanOrEqual(WORLD_SIZE - EXTRACTION_RADIUS)
  }
  state.extraction = { target, startedTick: state.tick }
  state.operation = { kind: 'defend', target: { ...player.pos }, ticks: 0, outcome: 'completed' }
  for (let i = 0; i < maxTicks && distance() > EXTRACTION_RADIUS; i++) {
    state.tick++
    for (const command of generateAutoPilotCommands(state)) {
      player = command.type === 'stop' ? applyStopCommand(player) : applyRotateCommand(applyMoveCommand(player, command), command)
    }
    state.entities.set(player.id, player)
    state = stepMovement(state)
    player = state.entities.get(player.id) as ShipEntity
  }
  expect(distance(), `stage ${state.stage}`).toBeLessThanOrEqual(EXTRACTION_RADIUS)
}

it('leaves all sixty deployment stations instead of holding the old defense point', () => {
  for (const stage of STATIC_DATA.stages) sailToStation(createInitialState('battleship', stage))
}, 15000)

it('turns away from a narrow cape near the world edge', () => {
  const state = createInitialState('battleship')
  const player = state.entities.get('ship.player') as ShipEntity
  player.pos = { x: 90, y: 70, z: 0 }
  player.angle = Math.PI
  state.mapObstacles = [{ id: 'cape', x: 650, y: 80, rx: 200, ry: 400 }]
  sailToStation(state)
})

it('avoids a blocked stern swing after the stage 8 night raid', () => {
  const state = createInitialState('battleship', 8)
  const player = state.entities.get('ship.player') as ShipEntity
  player.pos = { x: 8308, y: 9710, z: 0 }
  player.angle = -1.17
  player.speed = 1.1
  player.maxSpeed = 1.5
  player.turnRate = .01945
  // Use the standard extraction window now that the approach runs at combat speed.
  sailToStation(state)
})

it('does not complete at the ship position when all direct exit bearings are obstructed', () => {
  const state = createInitialState('battleship')
  const player = state.entities.get('ship.player') as ShipEntity
  player.pos = { x: 50, y: 50, z: 0 }
  player.angle = 0
  state.mapObstacles = [{ id: 'cape', x: 500, y: 500, rx: 430, ry: 430 }]
  const point = extractionTarget(state, player)
  expect(Math.hypot(point.x - player.pos.x, point.y - player.pos.y)).toBeGreaterThan(EXTRACTION_RADIUS)
  expect(hullTouchesLand(player, point.x, point.y, state.mapObstacles)).toBe(false)
  sailToStation(state)
})

it('avoids exposed approaches to detected ships without using hidden contacts', () => {
  const state = createInitialState()
  const player = state.entities.get('ship.player') as ShipEntity
  const enemy = state.entities.get('ship.enemy.boat.01') as ShipEntity
  state.mapObstacles = []
  player.pos = { x: WORLD_SIZE - 6000, y: WORLD_SIZE / 2, z: 0 }
  player.angle = 0
  const ahead = extractionTarget(state, player)
  expect(ahead.x).toBe(player.pos.x + 2400)
  enemy.pos = { ...ahead }
  expect(extractionTarget(state, player)).toEqual(ahead)
  state.detectedByPlayer.add(enemy.id)
  const safe = extractionTarget(state, player)
  expect(Math.hypot(safe.x - ahead.x, safe.y - ahead.y)).toBeGreaterThan(1000)
  const bearing = Math.atan2(safe.y - player.pos.y, safe.x - player.pos.x)
  expect(courseBlocked(player, bearing, 2400, state.mapObstacles)).toBe(false)
})
