import { describe, expect, it } from 'vitest'
import { createDebugState, createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { hullTouchesLand } from '../../src/game/simulation/shore-contact'
import { generateAutoPilotCommands } from '../../src/game/simulation/ai'
import { movementScale, stepCollisions, stepMovement } from '../../src/game/simulation/movement'
import { shipContact, shipContactDimensions } from '../../src/game/simulation/ship-contact'
import type { CombatState, MapObstacle, ShipEntity } from '../../src/game/simulation/types'

const initial = createInitialState()
const player = initial.entities.get('ship.player') as ShipEntity
const { length, beam } = shipContactDimensions(player)
const coast: MapObstacle = {
  id: 'island', x: 5500, y: 5000, rx: 500, ry: 1000,
  points: [{ x: 5000, y: 4000 }, { x: 6000, y: 4000 }, { x: 6000, y: 6000 }, { x: 5000, y: 6000 }],
}

function vessel(x: number, angle: number, speed: number): ShipEntity {
  return { ...player, pos: { x, y: 5000, z: 0 }, angle, speed, targetSpeed: speed }
}

function scenario(land: MapObstacle, ...ships: ShipEntity[]): CombatState {
  return { ...initial, mapObstacles: [land], entities: new Map(ships.map(s => [s.id, s])) }
}

describe('shore contact along the hull', () => {
  it('backs away from a cape only when there is water behind the ship on the chart', () => {
    for (const x of [0, 1000]) {
      const ship = vessel(x, 0, 0)
      ship.autoPilot = true
      const state = scenario({ id: 'cape', x: x + length / 2 + beam / 2 + 4, y: 5000, rx: 1, ry: 20 }, ship)
      state.extraction = { target: { x, y: 8000, z: 0 }, startedTick: 0 }
      const move = generateAutoPilotCommands(state).find(c => c.type === 'move')
      expect(move?.value).toBe((x === 0 ? .3 : -.3) * ship.maxSpeed)
    }
  })

  it('keeps sailing parallel when residual rudder would swing the stern into land', () => {
    const ship = vessel(5000 - beam / 2 - 3.01, Math.PI / 2, player.maxSpeed)
    ship.rudder = ship.turnRate
    expect(hullTouchesLand(ship, ship.pos.x, ship.pos.y, [coast])).toBe(false)
    const next = stepMovement(scenario(coast, ship)).entities.get(ship.id) as ShipEntity
    expect(next.angle).toBe(ship.angle)
    expect(next.pos.y).toBeGreaterThan(ship.pos.y)
    expect(next.rudder).toBeLessThan(ship.turnRate)
  })

  it('spawns the entire fleet clear of every stage coastline, including the debug map', () => {
    const stages = STATIC_DATA.stages.map(stage => createInitialState('battleship', stage.stage))
    for (const state of [...stages, createDebugState()]) {
      for (const ship of state.entities.values()) {
        if (ship.kind !== 'ship') continue
        expect(hullTouchesLand(ship, ship.pos.x, ship.pos.y, state.mapObstacles), ship.id).toBe(false)
      }
    }
  })

  it('clears a turning bow without changing heading or jumping a ship length', () => {
    const ship = vessel(5000 - beam / 2 - 5, Math.PI / 2 - .06, 0)
    const next = stepMovement(scenario(coast, ship)).entities.get(ship.id) as ShipEntity
    const projected = length / 2 * Math.cos(ship.angle) + beam / 2 * Math.sin(ship.angle)
    expect(next.pos.x + projected).toBeLessThan(5000)
    expect(ship.pos.x - next.pos.x).toBeLessThan(12)
    expect(next.angle).toBe(ship.angle)
  })

  it.each([
    { end: 'bow', angle: 0, speed: 3 },
    { end: 'stern', angle: Math.PI, speed: -1.5 },
  ])('stops the $end before the centre reaches land', ({ angle, speed }) => {
    const ship = vessel(5000 - length / 2 - 1, angle, speed)
    const next = stepMovement(scenario(coast, ship)).entities.get(ship.id) as ShipEntity
    expect(next.pos.x + length / 2).toBeLessThanOrEqual(5000)
    expect(next.speed).toBe(0)
    expect(next.targetSpeed).toBe(speed)
  })

  it('also stops at the bow on an elliptical island', () => {
    const ship = vessel(5000 - length / 2 - 1, 0, 3)
    const next = stepMovement(scenario({ ...coast, points: undefined }, ship)).entities.get(ship.id) as ShipEntity
    expect(next.pos.x + length / 2).toBeLessThanOrEqual(5000)
    expect(next.speed).toBe(0)
  })

  it('allows parallel passage with room for the beam but not the length', () => {
    const ship = vessel(5000 - beam / 2 - 5, Math.PI / 2, 3)
    const next = stepMovement(scenario(coast, ship)).entities.get(ship.id) as ShipEntity
    expect(next.pos.x).toBeCloseTo(ship.pos.x)
    expect(next.pos.y).toBeCloseTo(ship.pos.y + ship.speed * movementScale(initial))
    expect(next.speed).toBe(ship.speed)
  })

  it('prevents another ship pushing the broadside over a narrow headland between hull corners', () => {
    const ship = vessel(5000 - beam / 2 - 1, Math.PI / 2, 0)
    const pusher = { ...ship, id: 'pusher', pos: { ...ship.pos, x: ship.pos.x - beam + 8 } }
    const tipY = ship.pos.y + length * .13
    const headland = {
      ...coast,
      points: [
        { x: 5100, y: 4000 }, { x: 6000, y: 4000 }, { x: 6000, y: 6000 },
        { x: 5100, y: 6000 }, { x: 5100, y: tipY + 4 }, { x: 5000, y: tipY }, { x: 5100, y: tipY - 4 },
      ],
    }
    const next = stepCollisions(scenario(headland, ship, pusher))
    const pressed = next.entities.get(ship.id) as ShipEntity
    const other = next.entities.get(pusher.id) as ShipEntity
    expect(pressed.pos.x + beam / 2).toBeLessThanOrEqual(5000)
    expect(shipContact(pressed, other)).toBeUndefined()
  })
})
