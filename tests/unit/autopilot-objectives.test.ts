import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { generateAutoPilotCommands, shipCollisionAvoidance } from '../../src/game/simulation/ai'
import { coastalWaypoint } from '../../src/game/simulation/coastal-route'
import { TRANSPORT_ID } from '../../src/game/simulation/escort-deployment'
import { shipContactDimensions } from '../../src/game/simulation/ship-contact'
import type { ShipEntity } from '../../src/game/simulation/types'

function openSea() {
  const state = createInitialState('battleship', 17)
  const player = state.entities.get('ship.player') as ShipEntity
  player.pos = { x: 4000, y: 4000, z: 0 }
  player.angle = 0
  state.entities = new Map([[player.id, player]])
  state.entryPath = []
  state.mapObstacles = []
  return { state, player }
}

it('lets the flagship keep course through its moving screen but steer around a held escort', () => {
  const { state, player } = openSea()
  const escort = {
    ...player, id: 'ship.escort.1', angle: Math.PI,
    pos: { ...player.pos, x: player.pos.x + shipContactDimensions(player).length + 100 },
  }
  state.entities.set(escort.id, escort)
  expect(shipCollisionAvoidance(player, state)).toBeNull()
  expect(shipCollisionAvoidance(escort, state)).not.toBeNull()
  const enemy = { ...player, team: 'enemy' as const, id: 'ship.enemy.1', pos: { x: 8000, y: 4000, z: 0 } }
  state.entities.set(enemy.id, enemy)
  state.detectedByPlayer.add(enemy.id)
  expect(shipCollisionAvoidance(player, state)).not.toBeNull()
  state.detectedByPlayer.clear()
  state.escortOrders = { [escort.id]: 'hold' }
  expect(shipCollisionAvoidance(player, state)).not.toBeNull()
})

it('plans a detour during entry even if only the battleship beam clips the island', () => {
  const { state, player } = openSea()
  const target = { x: 12000, y: 4000, z: 0 }
  const shore = player.pos.y + shipContactDimensions(player).beam / 4
  state.entryPath = [target]
  state.mapObstacles = [{ id: 'cape', x: 8100, y: shore + 900, rx: 1000, ry: 900 }]
  expect(coastalWaypoint(player.pos, target, state.mapObstacles)).toBe(target)
  expect(coastalWaypoint(player.pos, target, state.mapObstacles, player)).not.toBe(target)
  expect(generateAutoPilotCommands(state).some(c => c.type === 'rotate')).toBe(true)
  state.mapObstacles = []
  expect(generateAutoPilotCommands(state).map(c => c.type)).toEqual(['move'])
})

it('holds the siege course instead of chasing the last visible defender', () => {
  const { state, player } = openSea()
  state.operation = { kind: 'siege', ticks: 0, target: { x: 4000, y: 9000, z: 0 } }
  state.entities.set('defender', { ...player, id: 'defender', team: 'enemy', pos: { x: 4000, y: 2000, z: 0 } })
  state.detectedByPlayer.add('defender')
  expect(generateAutoPilotCommands(state).find(c => c.type === 'rotate')?.value).toBeGreaterThan(0)
})

it('matches the live convoy instead of returning to the old escort rendezvous', () => {
  const { state, player } = openSea()
  state.operation = { kind: 'escort', ticks: 0, target: { x: 4000, y: 9000, z: 0 } }
  state.entities.set(TRANSPORT_ID, { ...player, id: TRANSPORT_ID, pos: { x: 3380, y: 4000, z: 0 }, targetSpeed: 1 })
  expect(generateAutoPilotCommands(state)).toEqual([{ type: 'move', actorId: player.id, tick: state.tick, value: 1 }])
})
