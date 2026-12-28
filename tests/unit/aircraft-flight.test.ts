import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { sortie } from '../../src/game/simulation/aircraft-launch'
import { stepAircraft } from '../../src/game/simulation/aircraft'
import { stepProjectiles } from '../../src/game/simulation/projectiles'
import { createRngStreams } from '../../src/game/simulation/random'
import type { ShipEntity } from '../../src/game/simulation/types'

it('checks attack and return range before movement but releases one bomb after movement', () => {
  const state = createInitialState()
  const player = state.entities.get('ship.player') as ShipEntity
  const plane = sortie('plane', 'carrier', 0, 1000, 1000, 0, 'bomber')
  plane.phase = 'attack'
  plane.pos.z = 150
  state.entities.set(plane.id, plane)
  state.entities.set(player.id, { ...player, pos: { x: 1220, y: 1000, z: 0 }, vel: { x: 1, y: -2, z: 0 } })
  state.entities.set(plane.homeId, { ...player, id: plane.homeId, team: 'enemy', pos: { x: 1196, y: 1000, z: 0 } })

  // Exactly 220 from the player. Moving 8 units into range does not trigger a drop yet.
  const approaching = stepAircraft({ ...state, tick: 100 })
  expect(approaching.entities.get(plane.id)).toMatchObject({ phase: 'attack', pos: { x: 1008 } })
  expect(approaching.entities.has('bomb:plane')).toBe(false)

  const released = stepAircraft({ ...approaching, tick: 101 })
  const launchPos = { x: 1016, y: 1000, z: 150 }
  const targetPos = { x: 1244, y: 952, z: 0 }
  expect(released.entities.get(plane.id)).toMatchObject({ phase: 'return', pos: launchPos })
  expect(released.entities.get('bomb:plane')).toMatchObject({ launchPos, targetPos, lifetime: 24 })

  // Exactly 180 from home and still in bombing range. Recover only on the next tick.
  const returning = stepAircraft({ ...released, tick: 102 })
  expect(returning.entities.get(plane.id)).toMatchObject({ phase: 'return', pos: { x: 1024 } })
  const recovered = stepAircraft({ ...returning, tick: 103 })
  expect(recovered.entities.has(plane.id)).toBe(false)
  expect(recovered.eventLog.filter(e => e.type === 'weapon.fired' && e.sourceId === plane.id)).toEqual([
    expect.objectContaining({ tick: 101, position: launchPos, targetPosition: targetPos }),
  ])
})

it('keeps the bomb hostile to the player after the bomber lands', () => {
  let state = createInitialState()
  const rng = createRngStreams(1).combat
  const player = state.entities.get('ship.player') as ShipEntity
  const plane = sortie('plane', 'carrier', 0, 1000, 1000, 0, 'bomber')
  const target = { x: 1170, y: 1000, z: 0 }
  state.entities.clear()
  state.entities.set(plane.id, { ...plane, phase: 'attack' })
  state.entities.set(player.id, { ...player, pos: target, vel: { x: 0, y: 0, z: 0 } })
  state.entities.set(plane.homeId, { ...player, id: plane.homeId, team: 'enemy', pos: { ...target, x: 1010 } })

  // The player dodges after release and the enemy carrier crosses the landing point.
  state = stepProjectiles(stepAircraft({ ...state, tick: 100 }), rng)
  state.entities.set(player.id, { ...player, pos: { ...target, y: 1300 } })
  state = stepAircraft({ ...state, tick: 101 })
  expect(state.entities.has(plane.id)).toBe(false)
  state.entities.set(plane.homeId, { ...player, id: plane.homeId, team: 'enemy', pos: target })
  for (let tick = 101; tick < 124; tick++) state = stepProjectiles({ ...state, tick }, rng)

  expect(state.entities.get(plane.homeId)).toMatchObject({ hp: player.hp })
  expect(state.eventLog).toContainEqual(expect.objectContaining({
    type: 'weapon.missed', sourceId: plane.id, blastRadius: 9 * Math.sqrt(22),
  }))
})
