import { expect, it } from 'vitest'
import { createDebugState, createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { combatModelScale } from '../../src/game/data/ship-dimensions'
import { stepAircraft } from '../../src/game/simulation/aircraft'
import { combatStep } from '../../src/game/simulation/combat'
import { blockedByStructure } from '../../src/game/simulation/gun-line-of-fire'
import { movementScale, stepCollisions, stepMovement, stepMovementAndCollisions } from '../../src/game/simulation/movement'
import { createRngStreams } from '../../src/game/simulation/random'
import { shipContactDimensions } from '../../src/game/simulation/ship-contact'
import { crossesShore, firstShoreImpact } from '../../src/game/simulation/shore-contact'
import { trainGuns } from '../../src/game/simulation/turret-traverse'
import type { CombatState, ShipEntity } from '../../src/game/simulation/types'
import { getWeaponConfig } from '../../src/game/simulation/weapon-strategies'
import { stepWeaponCooldowns } from '../../src/game/simulation/weapons'

it('keeps the previous 300-ship tick intact and replays salvo order and random streams', () => {
  const initial = createDebugState('battleship', undefined, 300, false)
  const before = structuredClone(initial)
  const rng = createRngStreams(111444)
  const first = combatStep(initial, [], rng, STATIC_DATA)
  const repeat = createRngStreams(111444)
  const replay = combatStep(initial, [], repeat, STATIC_DATA)
  expect(first.eventLog.some(e => e.type === 'weapon.fired')).toBe(true)
  expect(replay.eventLog).toEqual(first.eventLog)
  expect(repeat).toEqual(rng)
  const snapshot = structuredClone(first)
  const second = combatStep(first, [], rng, STATIC_DATA)
  expect(second.entities).not.toBe(first.entities)
  expect(first).toEqual(snapshot)
  expect(initial).toEqual(before)
})

it('copies entity maps when phases are called outside a combat tick', () => {
  const initial = createInitialState('cruiser', 40)
  const player = initial.entities.get('ship.player') as ShipEntity
  player.weapons[0]!.cooldownTick = 5
  player.traverse = { mounts: [], orders: [{ slot: 0, target: player.pos, until: 0 }] }
  initial.tick = 90
  const before = structuredClone(initial)
  const trained = trainGuns(initial, [], []).state
  const reloaded = stepWeaponCooldowns(initial)
  expect((trained.entities.get(player.id) as ShipEntity).traverse?.orders).toEqual([])
  expect((reloaded.entities.get(player.id) as ShipEntity).weapons[0]!.cooldownTick).toBeLessThan(5)
  for (const next of [trained, reloaded, stepAircraft(initial), stepMovementAndCollisions(initial)]) {
    expect(next.entities).not.toBe(initial.entities)
  }
  expect(initial).toEqual(before)
})

it('matches separate movement and contact passes for fast hulls across fleet index boundaries', () => {
  const initial = createInitialState('destroyer')
  const hull = initial.entities.get('ship.player') as ShipEntity
  const { length, beam } = shipContactDimensions(hull)
  const vessel = (i: number, x: number, y: number, speed: number): ShipEntity => ({
    ...hull, id: String(i).padStart(3, '0'), team: i === 31 ? 'player' : 'enemy',
    pos: { x, y, z: 0 }, vel: { x: speed, y: 0, z: 0 }, angle: 0,
    maxSpeed: 32, speed, targetSpeed: speed,
  })
  const close = [vessel(31, 8000, 8000, 0), vessel(32, 8000 + length + 3, 8000, -32),
    vessel(65, 8000 - length - 5, 8000, 32)]
  const fleet = Array.from({ length: 96 }, (_, i) =>
    close.find(s => Number(s.id) === i) ?? vessel(i, 30000 + i % 12 * 1000, 30000 + Math.floor(i / 12) * 1000, 0))
  const scene = (ships: ShipEntity[]): CombatState => ({
    ...initial, mapObstacles: [], entities: new Map(ships.map(s => [s.id, s])),
  })
  let expected = scene(close)
  const steps = Math.ceil(movementScale(initial) * 32 * 2 / Math.max(4, beam * .45))
  expect(steps).toBeGreaterThan(1)
  for (let i = 0; i < steps; i++) expected = stepCollisions(stepMovement(expected, 1 / steps, i === 0))
  const full = scene(fleet.reverse())
  const before = structuredClone(full)
  const actual = stepMovementAndCollisions(full)
  expect(actual.eventLog.some(e => e.type === 'ship.collision')).toBe(true)
  expect(actual.eventLog).toEqual(expected.eventLog)
  expect(actual.impactPairs).toEqual(expected.impactPairs)
  expect(actual.metrics).toEqual(expected.metrics)
  for (const ship of close) expect(actual.entities.get(ship.id)).toEqual(expected.entities.get(ship.id))
  expect(full).toEqual(before)
})

it('restores pairs immediately when a grounded ship is pushed outside its swept bounds', () => {
  const state = createInitialState('destroyer')
  const hull = state.entities.get('ship.player') as ShipEntity
  const player = { ...hull, pos: { x: 12001, y: 12000, z: 0 }, speed: 0, targetSpeed: 0, angle: 0 }
  state.mapObstacles = [{ id: 'bank', x: 12000, y: 12000, rx: 700, ry: 1200 }]
  state.entities = new Map([[player.id, player]])
  const safe = (stepMovement(state).entities.get(player.id) as ShipEntity).pos
  const { length } = shipContactDimensions(player)
  expect(safe.x - player.pos.x).toBeGreaterThan(length)
  const enemy: ShipEntity = { ...player, id: 'enemy', team: 'enemy', speed: -1, targetSpeed: -1,
    pos: { ...safe, x: safe.x + length - 2 } }
  state.entities.set(enemy.id, enemy)
  const expected = stepMovementAndCollisions(state)
  expect(expected.eventLog.some(e => e.type === 'ship.collision')).toBe(true)
  for (let i = 0; i < 64; i++) {
    const id = 'guest.' + i
    state.entities.set(id, { ...player, id, pos: { x: 30000 + 700 * i, y: 30000, z: 0 } })
  }
  const actual = stepMovementAndCollisions(state)
  expect(actual.eventLog).toEqual(expected.eventLog)
  expect(actual.entities.get(enemy.id)).toEqual(expected.entities.get(enemy.id))
  expect(actual.entities.get(player.id)).toEqual(expected.entities.get(player.id))
})

it('keeps the nearest splash when the route check encounters a more distant island first', () => {
  const island = (x: number) => ({ id: String(x), x, y: x, rx: 1, ry: 1,
    points: [{ x, y: x + 1 }, { x: x - 1, y: x }, { x, y: x - 1 }, { x: x + 1, y: x }] })
  const from = { x: 0, y: 0, z: 0 }, to = { x: 90000, y: 90000, z: 0 }
  const near = island(1000), far = island(89000)
  expect(crossesShore(from, to, [far, near])).toBe(true)
  expect(crossesShore(from, { ...to, y: 88000 }, [far, near])).toBe(false)
  expect(firstShoreImpact(from, to, [far, near])).toEqual(firstShoreImpact(from, to, [near]))
  expect(firstShoreImpact(from, to, [far, near])?.x).toBeCloseTo(999.41)
})

it('keeps narrow gaps and grazing shots identical to testing every individual fitting', () => {
  const ship = createInitialState('cruiser').entities.get('ship.player') as ShipEntity
  ship.angle = 0
  const scale = combatModelScale(ship.templateId)
  const parts = Array.from({ length: 160 }, (_, i) => ({
    x: 1 + (i % 3) * .04, halfX: .03, z: i % 16 * .1 - .8, halfZ: .04,
    bottom: Math.floor(i / 16) * .1, top: Math.floor(i / 16) * .1 + .08,
  }))
  const detail = { ...ship, traverse: { mounts: [], orders: [], structures: parts } }
  const section = { x: 1, halfX: .5, z: 0, halfZ: 1, bottom: 0, top: 1, parts }
  const indexed = { ...ship, traverse: { mounts: [], orders: [], structures: [section] } }
  const seen = new Set<boolean>()
  for (let i = 0; i < 256; i++) {
    const origin = { ...ship.pos, z: i % 20 * .05 * scale }
    const target = { ...origin, x: origin.x + scale * 2, y: origin.y + (i % 31 - 15) * .1 * scale }
    const hit = blockedByStructure(detail, origin, target)
    seen.add(hit)
    expect(blockedByStructure(indexed, origin, target)).toBe(hit)
  }
  expect(seen.size).toBe(2)
})

it('isolates cached measurements from callers, alternate weapon classes and scaled ships', () => {
  const ship = createInitialState('cruiser').entities.get('ship.player') as ShipEntity
  const { id, type } = ship.weapons[0]!
  const config = getWeaponConfig(id, type)
  const expected = { ...config }
  config.maxRange = 0
  getWeaponConfig(id, 'missile').cooldown = 0
  expect(getWeaponConfig(id, type)).toEqual(expected)
  const dimensions = shipContactDimensions(ship)
  const length = dimensions.length
  dimensions.length = 0
  expect(shipContactDimensions(ship).length).toBe(length)
  expect(shipContactDimensions({ ...ship, superweaponScale: 3 }).length).toBe(length * 3)
})
