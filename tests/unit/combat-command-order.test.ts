import { expect, it } from 'vitest'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { generateAutoPilotCommands } from '../../src/game/simulation/ai'
import { combatStep } from '../../src/game/simulation/combat'
import { createRngStreams } from '../../src/game/simulation/random'
import { shipContactDimensions } from '../../src/game/simulation/ship-contact'
import type { ShipEntity } from '../../src/game/simulation/types'
import { fireWeaponAtSlot } from '../../src/game/simulation/weapons'

it('fires at the actual heading and applies the helm once even with repeated input', () => {
  const state = createInitialState()
  const ship = state.entities.get('ship.player') as ShipEntity
  ship.autoPilot = false
  ship.speed = ship.maxSpeed
  for (const weapon of ship.weapons) weapon.autoFire = false
  const before = structuredClone(state)
  const target = { x: ship.pos.x, y: ship.pos.y - 1200, z: 0 }
  const turn = { tick: 1, actorId: ship.id, type: 'rotate', value: .03 } as const
  const next = combatStep(state, [
    turn,
    { tick: 1, actorId: ship.id, type: 'fire.slot', value: 0, target },
    turn,
  ], createRngStreams(12345), STATIC_DATA)

  expect(state).toEqual(before)
  const shot = fireWeaponAtSlot(state, ship.id, 0, target, createRngStreams(12345).combat)
  const fired = next.eventLog.find(e => e.type === 'weapon.fired' && e.sourceId === ship.id)
  expect(fired?.position).toBeDefined()
  expect(fired?.position).toEqual(shot.eventLog[0]?.position)
  const after = next.entities.get(ship.id) as ShipEntity
  const once = combatStep(state, [turn], createRngStreams(12345), STATIC_DATA)
  expect(after.angle).toBeGreaterThan(ship.angle)
  expect(after.angle).toEqual((once.entities.get(ship.id) as ShipEntity).angle)
  expect(after.weapons[0]!.ammo).toBe(ship.weapons[0]!.ammo - fired!.salvoCount!)
})

it('avoids the nearest ship in the path and keeps the first contact on equal gaps', () => {
  const state = createInitialState()
  const ship = state.entities.get('ship.player') as ShipEntity
  ship.autoPilot = true
  ship.angle = 0
  state.entities.clear()
  state.entities.set(ship.id, ship)
  const { length } = shipContactDimensions(ship)
  const addShip = (id: string, gap: number, lateral: number) => {
    const pos = { x: ship.pos.x + length + gap, y: ship.pos.y + lateral, z: 0 }
    state.entities.set(id, { ...ship, id, pos })
  }
  addShip('far', 150, 10)
  addShip('outside', 20, 1000)
  addShip('nearest', 60, -10)
  addShip('tied', 60, 10)
  expect(generateAutoPilotCommands(state)).toEqual([
    { tick: state.tick, actorId: ship.id, type: 'rotate', value: ship.turnRate },
    { tick: state.tick, actorId: ship.id, type: 'move', value: ship.maxSpeed * .25 },
  ])
})
