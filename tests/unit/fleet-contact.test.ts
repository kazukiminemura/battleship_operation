import { describe, expect, it } from 'vitest'
import { masteryReward } from '../../src/game/campaign/mastery'
import { createInitialState } from '../../src/game/data/masterdata'
import { stepCollisions, stepMovementAndCollisions } from '../../src/game/simulation/movement'
import { shipContact, shipContactDimensions } from '../../src/game/simulation/ship-contact'
import type { CombatState, ShipEntity } from '../../src/game/simulation/types'
import { BuildingRenderer } from '../../src/game/rendering/building-renderer'

const initial = () => createInitialState()
function ship(id: string, overrides: Partial<ShipEntity> = {}): ShipEntity {
  return { ...(initial().entities.get('ship.player') as ShipEntity), id, pos: { x: 1000, y: 1000, z: 0 }, angle: 0, speed: 0, targetSpeed: 0, vel: { x: 0, y: 0, z: 0 }, ...overrides }
}
function state(ships: ShipEntity[]): CombatState { return { ...initial(), mapObstacles: [], entities: new Map(ships.map(s => [s.id, s])) } }
function remaining(s: CombatState) { return [...s.entities.values()].filter(e => e.kind === 'ship' && !e.destroyed) as ShipEntity[] }

describe('fleet hull contact', () => {
  it('caps a full-speed head-on collision and charges once until the hulls separate', () => {
    const a = ship('ship.player', { speed: 6, targetSpeed: 6, maxSpeed: 6, armor: 0 })
    const b = ship('enemy', { team: 'enemy', speed: 6, targetSpeed: 6, maxSpeed: 6, armor: 0,
      angle: Math.PI, pos: { ...a.pos, x: a.pos.x + shipContactDimensions(a).length + 1 } })
    let next = stepMovementAndCollisions(state([a, b]))
    const vessel = (id: string) => next.entities.get(id) as ShipEntity
    expect(vessel(a.id).hp).toBeCloseTo(a.maxHp * .99)
    for (let tick = 1; tick <= 90; tick++) next = stepMovementAndCollisions({ ...next, tick })
    expect(vessel(a.id).hp).toBeCloseTo(a.maxHp * .99)
    expect(vessel(b.id).hp).toBeCloseTo(b.maxHp * .99)
    expect(next.metrics.playerDamageTaken).toBeCloseTo(a.maxHp * .01)
    expect(next.eventLog.filter(e => e.type === 'ship.collision')).toHaveLength(2)
    expect(shipContact(vessel(a.id), vessel(b.id))).toBeUndefined()

    const away = { ...vessel(b.id), pos: { ...b.pos, x: b.pos.x + 100 } }
    next = stepCollisions({ ...next, entities: new Map(next.entities).set(b.id, away) })
    const returning = { ...b, hp: away.hp }
    next = stepMovementAndCollisions({ ...next, entities: new Map(next.entities).set(b.id, returning) })
    expect(vessel(a.id).hp).toBeCloseTo(a.maxHp * .98)
  })

  it.each(['enemy', 'z-enemy'])('keeps no-damage recon credit when only an escort collides with %s', id => {
    const flagship = ship('ship.player', { pos: { x: 3000, y: 3000, z: 0 } })
    const escort = ship('ship.escort.1', { vel: { x: 0, y: 2, z: 0 } })
    const enemy = ship(id, { team: 'enemy', pos: { ...escort.pos, y: escort.pos.y + 2 } })
    const next = stepCollisions({ ...state([flagship, escort, enemy]), stage: 6 })
    expect((next.entities.get(escort.id) as ShipEntity).hp).toBeLessThan(escort.hp)
    expect(next.entities.get(flagship.id)).toMatchObject({ hp: flagship.hp })
    expect(masteryReward({
      ...next, missionResult: 'completed', operation: { kind: 'recon', ticks: 90, outcome: 'completed' },
    })).toBe(400)
    expect(next.metrics.playerDamageTaken).toBe(0)
  })

  it('counts separate enemy hulls independently and applies armor after the cap', () => {
    const a = ship('ship.escort.1', { armor: 100 })
    const enemies = [-1, 1].map(sign => ship('enemy' + sign, {
      team: 'enemy', pos: { ...a.pos, y: a.pos.y + sign * (shipContactDimensions(a).beam - 1) },
      vel: { x: 0, y: -sign * 20, z: 0 },
    }))
    const next = stepCollisions(state([a, ...enemies]))
    expect((next.entities.get(a.id) as ShipEntity).hp).toBeCloseTo(a.maxHp * .99)
    expect(next.eventLog.filter(e => e.type === 'ship.collision' && e.sourceId === a.id)).toHaveLength(2)
  })

  it.each([
    [1, 200, 199.36, false, 'enemy'],
    [5, 200, 198, false, 'enemy'],
    [5, 200, 198, false, 'z-enemy'],
    [5, 50, 48, false, 'enemy'],
    [5, 2, 0, true, 'enemy'],
  ] as const)('limits ram damage at speed %s and HP %s to leave %s HP (sunk=%s, id=%s)', (closing, hp, expectedHp, sunk, id) => {
    const player = ship('player', { hp: 800, maxHp: 800, armor: 0, vel: { x: 0, y: closing, z: 0 } })
    const enemy = ship(id, {
      team: 'enemy', hp, maxHp: 200, armor: 0, pos: { x: 1000, y: 1002, z: 0 },
    })
    const result = stepCollisions(state([player, enemy]))
    expect(result.entities.get(enemy.id)).toMatchObject({ hp: expectedHp, destroyed: sunk })
    expect(result.entities.get(player.id)).toMatchObject({ hp: 800 - closing * 16 * .01 })
    expect(result.metrics.enemiesDestroyed).toBe(Number(sunk))
    expect(result.eventLog.filter(e => e.type === 'entity.destroyed')).toHaveLength(Number(sunk))
  })

  it('separates coincident friendly hulls without friendly damage or input mutation', () => {
    const a = ship('a'), b = ship('b')
    const next = stepCollisions(state([a, b]))
    const [left, right] = remaining(next)
    expect(shipContact(left!, right!)).toBeUndefined()
    expect(left!.hp).toBe(a.hp)
    expect(right!.hp).toBe(b.hp)
    expect(a.pos).toEqual(b.pos)
  })
  it('separates hulls even when their velocities already point apart', () => {
    const a = ship('a', { vel: { x: 0, y: -2, z: 0 } })
    const b = ship('b', { team: 'enemy', pos: { x: 1000, y: 1002, z: 0 }, vel: { x: 0, y: 2, z: 0 } })
    const [left, right] = remaining(stepCollisions(state([a, b])))
    expect(shipContact(left!, right!)).toBeUndefined()
    expect(left!.hp).toBe(a.hp)
  })
  it('resolves a crowded group consistently regardless of map insertion order', () => {
    const group = [ship('a'), ship('b'), ship('c'), ship('d')]
    const result = remaining(stepCollisions(state(group)))
    for (let i = 0; i < result.length; i++) for (let j = i + 1; j < result.length; j++) expect(shipContact(result[i]!, result[j]!)).toBeUndefined()
    const reversed = remaining(stepCollisions(state([...group].reverse()))).sort((a,b) => a.id < b.id ? -1 : 1)
    expect(result.map(s => s.pos)).toEqual(reversed.map(s => s.pos))
  })
  it('blocks a high-speed crossing while preserving throttle for recovery', () => {
    const mover = ship('a', { pos: { x: 1000, y: 650, z: 0 }, angle: Math.PI / 2, speed: 600, targetSpeed: 600, maxSpeed: 600 })
    const blocker = ship('b')
    const [a, b] = remaining(stepMovementAndCollisions(state([mover, blocker])))
    expect(a!.pos.y).toBeLessThan(b!.pos.y)
    expect(a!.speed).toBeLessThanOrEqual(.11)
    expect(a!.targetSpeed).toBe(600)
    expect(shipContact(a!, b!)).toBeUndefined()
  })
  it('preserves close parallel sailing rather than using an oversized circle', () => {
    const a = ship('a'), b = ship('b', { pos: { x: 1000, y: 1060, z: 0 } })
    expect(shipContact(a,b)).toBeUndefined()
    expect(remaining(stepCollisions(state([a,b]))).map(s => s.pos)).toEqual([a.pos,b.pos])
    expect(shipContactDimensions(a).length).toBeGreaterThan(300)
  })
})

it('keeps destroyed facility geometry at its original dimensions and adds fire', () => {
  const boxes: unknown[][] = []
  const gradient = { addColorStop() {} }
  const context = new Proxy({ createRadialGradient: () => gradient }, { get: (target, prop) => prop in target ? target[prop as keyof typeof target] : () => {} })
  const renderer = Object.create(BuildingRenderer.prototype)
  renderer.view = { ctx: context, iso: { scale: .2 }, project: (x: number, y: number) => [x, y] }
  renderer.drawIsoBox = (...args: unknown[]) => boxes.push(args)
  const building = { kind: 'building', id: 'base', templateId: 'building.command.bunker', hp: 100, maxHp: 100, radius: 44, pos: { x: 100, y: 100, z: 0 }, destroyed: false }
  renderer.renderBuilding(building, 100)
  const intact = boxes.map(args => args.slice(0,5))
  boxes.length = 0
  let fire = false
  renderer.renderBuildingFire = () => { fire = true }
  renderer.renderBuilding({ ...building, destroyed: true, hp: 0 }, 100)
  expect(boxes.map(args => args.slice(0,5))).toEqual(intact)
  expect(fire).toBe(true)
})
