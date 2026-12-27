import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { cycleEscort, cycleFleetOrder, deployEscorts, deployTransport, escortCommands, TRANSPORT_ID } from '../../src/game/simulation/escorts'
import { formationOffset, stations } from '../../src/game/simulation/escort-formation'
import { KNOTS_PER_UNIT, stepMovement } from '../../src/game/simulation/movement'
import { TICKS_PER_SECOND } from '../../src/game/simulation/ticker'
import type { ShipEntity } from '../../src/game/simulation/types'

function openWater() {
  const state = createInitialState('destroyer', 1, [])
  const player = state.entities.get('ship.player') as ShipEntity
  const leader = { ...player, pos: { x: 5000, y: 5000, z: 0 }, angle: 0, vel: { x: 0, y: 0, z: 0 } }
  state.mapObstacles = []
  state.entities = new Map([[leader.id, leader]])
  return deployEscorts(deployTransport(state, leader), ['guard', 'aa'])
}

it.each(['follow', 'screen', 'guard', 'focus', 'column'] as const)('keeps all nine %s stations clear of each other and their anchor', order => {
  const assigned = [{ forward: 0, side: 0 }]
  for (const [index, station] of stations.entries()) {
    const target = formationOffset(station, index, order)
    for (const other of assigned) {
      expect(Math.hypot(target.forward - other.forward, target.side - other.side)).toBeGreaterThanOrEqual(320)
    }
    assigned.push(target)
  }
})

it('selects and commands the ninth escort independently, then returns to fleet control', () => {
  let fleet = deployEscorts(openWater(), stations.map(() => 'guard'))
  for (const station of stations) {
    fleet = cycleEscort(fleet)
    expect(fleet.selectedEscort).toBe(station.id)
  }
  fleet = cycleFleetOrder({ ...fleet, fleetOrder: 'guard' })
  expect(fleet.escortOrders).toEqual({ 'ship.escort.9': 'hold' })
  expect(escortCommands(fleet).filter(c => c.type === 'stop').map(c => c.actorId)).toEqual(['ship.escort.9'])
  expect(cycleEscort(fleet).selectedEscort).toBeUndefined()
})

it('keeps a 12 kt transport and its guard together at 108 metres per second', () => {
  const fleet = openWater()
  fleet.opening = undefined
  fleet.fleetOrder = 'guard'
  const cargo = fleet.entities.get(TRANSPORT_ID) as ShipEntity
  cargo.speed = cargo.targetSpeed
  const guard = fleet.entities.get('ship.escort.1') as ShipEntity
  guard.pos = { ...cargo.pos, x: cargo.pos.x + 200, y: cargo.pos.y - 352 }
  guard.speed = guard.targetSpeed = cargo.speed
  const next = stepMovement(fleet, TICKS_PER_SECOND)
  const moved = next.entities.get(TRANSPORT_ID) as ShipEntity
  expect(moved.speed * KNOTS_PER_UNIT).toBeCloseTo(12)
  expect(moved.pos.x - cargo.pos.x).toBeCloseTo(108)
  const follow = escortCommands(next).find(c => c.actorId === guard.id && c.type === 'move')
  expect(follow?.value).toBeCloseTo(moved.speed)
})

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
