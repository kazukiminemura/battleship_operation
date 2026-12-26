import { expect, it } from 'vitest'
import { createInitialState, createDebugState, STATIC_DATA } from '../../src/game/data/masterdata'
import { airfield, airfieldSites, airfieldPoint } from '../../src/game/data/airfield'
import { portSites, fuelTank, shedHalfWidth, shedHalfDepth, tankRadius } from '../../src/game/data/port'
import { facilities } from '../../src/game/rendering/facility-art'
import { shipContactDimensions } from '../../src/game/simulation/ship-contact'
import { isOnLand } from '../../src/game/simulation/movement'
import { stepAircraft } from '../../src/game/simulation/aircraft'
import { stepProjectiles } from '../../src/game/simulation/projectiles'
import { createRngStreams } from '../../src/game/simulation/random'
import type { BuildingEntity, ProjectileEntity, ShipEntity } from '../../src/game/simulation/types'

it('projects facility foundations and the island strip at the scale of the 263 m battleship', () => {
  const player = createInitialState('battleship').entities.get('ship.player') as ShipEntity
  const metre = shipContactDimensions(player).length / 263
  expect(facilities.command.length / metre).toBeCloseTo(29.25 * 1.65)
  expect(facilities.depot.length / metre).toBeCloseTo(36.9 * 1.65)
  expect(facilities.radar.top / metre).toBeCloseTo(34.5 * 1.65)
  expect(facilities.tower.top / metre).toBeCloseTo(22 * 1.65)
  expect(facilities.hangar.length / metre).toBeCloseTo(28.5 * 1.4)
  expect(airfield.runway / metre).toBeCloseTo(1200)
  expect(airfield.width / metre).toBeCloseTo(40)
  for (const site of airfieldSites) {
    const model = facilities[site.kind]
    expect(site.y - model.depth / 2).toBeGreaterThan(airfield.width / 2)
    expect(Math.abs(site.x) + model.length / 2).toBeLessThan(airfield.apron / 2)
  }
})

it('keeps the runway on land in all stages and the debug map', () => {
  const stages = STATIC_DATA.stages.map(stage => createInitialState('destroyer', stage.stage))
  for (const state of [...stages, createDebugState()]) {
    for (const base of state.entities.values()) {
      if (base.kind !== 'building' || !base.templateId.includes('airfield')) continue
      for (let i = -10; i <= 10; i++) for (const side of [-1, 1]) {
        for (const [length, offset] of [[airfield.runway, side * airfield.width / 2],
          [airfield.taxiway, airfield.lane + side * airfield.taxiWidth / 2],
          [airfield.apron, airfield.row + airfield.depth / 3]] as const) {
          expect(isOnLand(...airfieldPoint(base, length * i / 20, offset), state.mapObstacles), base.id).toBe(true)
        }
      }
    }
  }
})

it.each([false, true])('registers threshold hits and stops launches after destruction (debug %s)', debug => {
  const state = debug ? createDebugState() : createInitialState('destroyer', 31)
  const base = [...state.entities.values()].find(e => e.kind === 'building' && e.templateId.includes('airfield')) as BuildingEntity
  const launch = stepAircraft({ ...state, tick: 90 })
  const [startX, startY] = airfieldPoint(base, -airfield.threshold, 0)
  expect(launch.eventLog.find(e => e.sourceId === base.id && e.type === 'entity.spawned')?.position)
    .toEqual({ x: startX, y: startY, z: 0 })
  const [x, y] = airfieldPoint(base, airfield.threshold, 0)
  const shot: ProjectileEntity = {
    id: 'shell', kind: 'projectile', pos: { x: x - 10, y, z: 0 }, vel: { x: 10, y: 0, z: 0 },
    weaponType: 'gun', ownerId: 'ship.player', initialLifetime: 1, lifetime: 1, maxHeight: 20, damage: 60, destroyed: false,
  }
  state.entities.set(shot.id, shot)
  const rng = createRngStreams(1).combat
  const overhead = { ...shot, pos: { ...base.pos }, lifetime: 2, initialLifetime: 2 }
  const crossing = stepProjectiles({ ...state, entities: new Map(state.entities).set(shot.id, overhead) }, rng)
  expect(crossing.entities.get(base.id)).toEqual(base)
  expect(stepProjectiles(crossing, rng).entities.get(base.id)).toMatchObject({ hp: base.hp - shot.damage })
  const after = stepProjectiles(state, rng)
  const damaged = after.entities.get(base.id) as BuildingEntity
  expect(damaged.runwayHits?.[0]?.along).toBeCloseTo(airfield.threshold)
  expect(damaged.hp).toBe(base.hp - shot.damage)
  expect(base.runwayHits).toBeUndefined()
  after.entities.set(shot.id, { ...shot, damage: base.hp })
  const destroyed = stepProjectiles(after, rng)
  expect(destroyed.entities.get(base.id)).toMatchObject({ destroyed: true })
  expect(stepAircraft({ ...destroyed, tick: 90 }).eventLog.some(e => e.sourceId === base.id && e.type === 'entity.spawned')).toBe(false)
})

it('keeps enlarged warehouse corners and tank rims on the quay', () => {
  const port = createInitialState().mapObstacles.find(o => o.port)!
  for (const site of portSites) {
    const points = site.templateId === fuelTank
      ? Array.from({ length: 32 }, (_, i) => [tankRadius * Math.cos(i * Math.PI / 16), tankRadius * Math.sin(i * Math.PI / 16)] as const)
      : [-1, 1].flatMap(x => [-1, 1].map(y => [x * shedHalfWidth, y * shedHalfDepth] as const))
    for (const [dx, dy] of points) {
      expect(isOnLand(port.x + site.x + dx, port.y + site.y + dy, [port])).toBe(true)
    }
  }
})
