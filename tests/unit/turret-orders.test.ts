import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { TICKS_PER_SECOND } from '../../src/game/simulation/ticker'
import { trainGuns } from '../../src/game/simulation/turret-traverse'
import type { CombatState, Command, ShipEntity } from '../../src/game/simulation/types'

function turret(state: CombatState) {
  return (state.entities.get('ship.player') as ShipEntity).traverse!
}

it('slews once toward a manual order and accepts automatic aim only after the two-second deadline', () => {
  const state = createInitialState()
  const ship = state.entities.get('ship.player') as ShipEntity
  ship.angle = 0
  ship.weapons = [{ id: 'secondary', type: 'secondary', name: 'Secondary', ammo: 10, maxAmmo: 10, cooldownTick: 0, autoFire: true }]
  const home = -Math.PI / 2
  ship.traverse = {
    mounts: [{ slot: 0, index: 0, visual: 0, x: 0, z: 0, home, yaw: home, boxes: [], obstacles: [], radius: 1 }],
    orders: [],
  }
  const manual: Command = {
    tick: 7, actorId: ship.id, type: 'fire.secondary', target: { ...ship.pos, y: ship.pos.y - 100 },
  }
  const auto = (tick: number): Command => ({
    tick, actorId: ship.id, type: 'fire.slot', value: 0, target: { ...ship.pos, y: ship.pos.y + 100 },
  })
  const first = trainGuns({ ...state, tick: manual.tick }, [manual], [auto(manual.tick)])
  const until = manual.tick + 2 * TICKS_PER_SECOND
  expect(first.fire).toEqual([])
  expect(turret(first.state).mounts[0]!.yaw).toBeCloseTo(home + 4 / TICKS_PER_SECOND)
  expect(turret(first.state).orders).toEqual([{ slot: 0, target: manual.target, until }])
  expect(turret(state).mounts[0]!.yaw).toBe(home)

  // Skip intervening updates so the mount is still turning at the expiry boundary.
  const held = trainGuns({ ...first.state, tick: until }, [], [auto(until)])
  expect(turret(held.state).orders[0]?.target).toEqual(manual.target)
  const next = trainGuns({ ...held.state, tick: until + 1 }, [], [auto(until + 1)])
  expect(turret(next.state).orders).toEqual([{ slot: 0, target: auto(until + 1).target, until: until + 1 }])
})
