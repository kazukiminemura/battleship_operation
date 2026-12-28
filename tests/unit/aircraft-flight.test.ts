import { expect, it } from 'vitest'
import { createInitialState, makeShipFromTemplate } from '../../src/game/data/masterdata'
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

it.each([
  ['light-carrier', 'dive', 'weapon.aircraft.bomb', 1, 36],
  ['carrier', 'torpedo', 'weapon.torpedo.533mm.basic', 1, 56],
  ['carrier', 'naval-jet', 'weapon.missile.rocket.12cm', 4, 9],
  ['aviation-battleship', 'naval-jet', 'weapon.missile.rocket.12cm', 4, 9],
  ['submarine-carrier', 'torpedo', 'weapon.torpedo.533mm.basic', 1, 56],
] as const)('%s launches a %s that strikes once and recovers', (role, frame, weaponId, count, damage) => {
  const state = createInitialState('battleship', 60)
  const player = state.entities.get('ship.player') as ShipEntity
  const home = makeShipFromTemplate({ id: 'carrier', templateId: 'hull.enemy.' + role,
    x: 5000, y: 5000, angle: 0, team: 'enemy' })
  player.pos = { x: 7000, y: 5000, z: 0 }
  player.vel = { x: 0, y: 0, z: 0 }
  state.entities.clear()
  state.entities.set(player.id, player)
  state.entities.set(home.id, home)
  state.mapObstacles = []
  state.entryPath = []
  state.engagementTick = 0
  const rng = createRngStreams(5).combat
  let current = stepAircraft({ ...state, tick: 150 })
  const plane = [...current.entities.values()].find(e => e.kind === 'aircraft' && e.airframe === frame)
  if (!plane || plane.kind !== 'aircraft') throw new Error('Missing ' + frame)
  expect(plane.payloadRate).toBeCloseTo(1.18)
  let peak = 0
  for (let tick = 151; tick < 620; tick++) {
    current = stepAircraft({ ...current, tick })
    const active = current.entities.get(plane.id)
    if (active?.kind === 'aircraft') peak = Math.max(peak, active.pos.z)
    current = stepProjectiles(current, rng)
  }
  expect(current.entities.has(plane.id)).toBe(false)
  const events = current.eventLog.filter(e => e.sourceId === plane.id)
  const fired = events.filter(e => e.type === 'weapon.fired')
  expect(fired.map(e => e.weaponId)).toEqual(Array(count).fill(weaponId))
  if (frame === 'dive') {
    expect(peak).toBe(260)
    expect(fired[0]!.position!.z).toBeLessThanOrEqual(80)
  }
  if (frame === 'torpedo') expect(fired[0]!.position!.z).toBe(0)
  const hits = events.filter(e => e.type === 'weapon.hit' && e.targetId === player.id)
  expect(hits).toHaveLength(count)
  expect(hits[0]!.damage).toBeCloseTo(damage * 1.18)
})
