import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { deployEscorts, deployTransport, escortCommands, TRANSPORT_ID } from '../../src/game/simulation/escorts'
import type { ShipEntity } from '../../src/game/simulation/types'

function openWater() {
  const state = createInitialState('destroyer', 1, [])
  const player = state.entities.get('ship.player') as ShipEntity
  const leader = { ...player, pos: { x: 5000, y: 5000, z: 0 }, angle: 0, vel: { x: 0, y: 0, z: 0 } }
  state.mapObstacles = []
  state.entities = new Map([[leader.id, leader]])
  return deployEscorts(deployTransport(state, leader), ['guard', 'aa'])
}

it('guards the transport astern, then turns toward the flagship if the transport sinks', () => {
  const fleet = openWater()
  fleet.fleetOrder = 'guard'
  const turn = () => escortCommands(fleet).find(c => c.actorId === 'ship.escort.1' && c.type === 'rotate')?.value
  // First escort starts 50 behind and 440 to port. Guard station is 200 ahead and 352 to port.
  expect(turn()).toBeCloseTo(Math.atan2(88, -370))
  const transport = fleet.entities.get(TRANSPORT_ID) as ShipEntity
  fleet.entities.set(transport.id, { ...transport, destroyed: true, hp: 0 })
  expect(turn()).toBeCloseTo(Math.atan2(88, 250))
})

it('advances the screen while an individual follow order keeps the second escort on station', () => {
  const fleet = openWater()
  fleet.fleetOrder = 'screen'
  fleet.escortOrders = { 'ship.escort.2': 'follow' }
  const moves = escortCommands(fleet).filter(c => c.type === 'move')
  expect(moves.map(c => c.actorId)).toEqual(['ship.escort.1', 'ship.escort.2'])
  expect(moves[0]!.value).toBeGreaterThan(0)
  expect(moves[1]!.value).toBe(0)
})
