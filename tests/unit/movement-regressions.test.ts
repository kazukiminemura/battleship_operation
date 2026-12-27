import { describe, expect, it } from 'vitest'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { combatStep } from '../../src/game/simulation/combat'
import { movementScale, stepCollisions, stepMovement, stepMovementAndCollisions, WORLD_SIZE } from '../../src/game/simulation/movement'
import { shipContactDimensions } from '../../src/game/simulation/ship-contact'
import { generateAiCommands } from '../../src/game/simulation/ai'
import { createRngStreams } from '../../src/game/simulation/random'
import type { CombatState, ShipEntity } from '../../src/game/simulation/types'

function vessel(id: string, overrides: Partial<ShipEntity> = {}): ShipEntity {
  return { ...(createInitialState().entities.get('ship.player') as ShipEntity), id, angle: 0, pos: { x: 1000, y: 1000, z: 0 }, speed: 3, targetSpeed: 3, speedLevel: 'cruise', vel: { x: 4.5, y: 0, z: 0 }, ...overrides }
}
function state(ships: ShipEntity[]): CombatState { return { ...createInitialState(), mapObstacles: [], entities: new Map(ships.map(s => [s.id, s])) } }

describe('movement regressions', () => {
  it.each([
    [1, 2.5, 1.8], [1, -0.75, 1.8], [4, 2.5, 1.5], [4, -0.75, 1.5],
  ])('doubles travel for all ships including the transport on stage %i at unchanged engine speed %s', (stage, speed, base) => {
    const ships = ['ship.player', 'ship.escort.1', 'ship.transport', 'enemy'].map(id =>
      vessel(id, { speed, targetSpeed: speed, team: id === 'enemy' ? 'enemy' : 'player' }))
    const moved = stepMovement({ ...state(ships), opening: createInitialState('destroyer', stage).opening })
    for (const ship of ships) {
      const next = moved.entities.get(ship.id) as ShipEntity
      const distance = speed * base * 2
      expect(next.speed).toBe(speed)
      expect(next.targetSpeed).toBe(speed)
      expect(next.pos.x - ship.pos.x).toBeCloseTo(distance)
      expect(next.vel.x).toBeCloseTo(distance)
    }
  })

  it('keeps the same movement scale near and far from contacts, buoys and objectives', () => {
    const player = vessel('ship.player')
    const enemy = vessel('enemy', { team: 'enemy', pos: { x: 1900, y: 1000, z: 0 } })
    const s = state([player, enemy])
    const base = movementScale(s)
    expect(WORLD_SIZE).toBe(96000)
    s.entryPath = [{ x: 33000, y: 1000 }]
    expect(movementScale(s)).toBe(base)
    const moved = stepMovementAndCollisions(s).entities.get(player.id) as ShipEntity
    expect(moved.speed).toBe(player.speed)
    expect(moved.pos.x - player.pos.x).toBeCloseTo(player.speed * base)
    s.detectedByPlayer.add(enemy.id)
    expect(movementScale(s)).toBe(base)
    s.detectedByPlayer.clear()
    s.entryPath = [{ x: 1600, y: 1000 }]
    expect(movementScale(s)).toBe(base)
    s.entryPath = []
    s.engagementTick = 0
    expect(movementScale(s)).toBe(base)
    s.operation = { kind: 'defend', target: player.pos, ticks: 0 }
    expect(movementScale(s)).toBe(base)
  })

  it('covers the same distance in one second of passage and close-range gunfire', () => {
    function sail(fire: boolean) {
      const player = vessel('ship.player', { autoPilot: false, speed: 2.5, targetSpeed: 2.5 })
      for (const weapon of player.weapons) weapon.autoFire = false
      const enemy = vessel('enemy', {
        team: 'enemy', pos: { x: fire ? 1900 : 33000, y: 1000, z: 0 }, weapons: [],
      })
      let s = state([player, enemy])
      s.entryPath = [{ x: 33000, y: 1000 }]
      const rng = createRngStreams(12345)
      let fired = false
      for (let tick = 1; tick <= 30; tick++) {
        s = combatStep(s, fire ? [{
          tick, actorId: player.id, type: 'fire.slot', value: 0, target: enemy.pos,
        }] : [], rng, STATIC_DATA)
        fired ||= s.eventLog.some(e => e.type === 'weapon.fired' && e.sourceId === player.id)
      }
      expect(fired).toBe(fire)
      const end = s.entities.get(player.id) as ShipEntity
      expect(end.speed).toBe(player.speed)
      return end.pos.x - player.pos.x
    }
    const passage = sail(false)
    expect(sail(true)).toBeCloseTo(passage)
    expect(passage).toBeCloseTo(270)
  })

  it('keeps throttle on contact, leaves the leading ship moving, and resumes after clearance', () => {
    const follower = vessel('a')
    const leader = vessel('b', { pos: { x: 1000 + shipContactDimensions(follower).length - 1, y: 1000, z: 0 }, speed: 1, targetSpeed: 1, vel: { x: 1.5, y: 0, z: 0 } })
    const contact = stepCollisions(state([follower, leader]))
    const a = contact.entities.get('a') as ShipEntity, b = contact.entities.get('b') as ShipEntity
    expect(a.targetSpeed).toBe(3)
    expect(a.speedLevel).toBe('cruise')
    expect(a.speed).toBeCloseTo(1)
    expect(b.speed).toBe(1)
    const clear = stepMovementAndCollisions(state([a])).entities.get('a') as ShipEntity
    expect(clear.speed).toBeGreaterThan(a.speed)
    expect(clear.pos.x).toBeGreaterThan(a.pos.x)
  })

  it('does not jump back from shore or lose throttle when turning away', () => {
    const v = vessel('a', { angle: -Math.PI / 2 })
    // Start with the bow just offshore so the initial pose is navigable.
    v.pos = { x: 5000, y: 5480 + shipContactDimensions(v).length / 2 + 4, z: 0 }
    const s = { ...state([v]), mapObstacles: [{ id: 'coast', x: 5000, y: 5050, rx: 620, ry: 430 }] }
    const stopped = stepMovement(s).entities.get('a') as ShipEntity
    expect(stopped.pos).toEqual(v.pos)
    expect(stopped.targetSpeed).toBe(3)
    const away = stepMovement({ ...s, entities: new Map([['a', { ...stopped, angle: Math.PI / 2 }]]) }).entities.get('a') as ShipEntity
    expect(away.pos.y).toBeGreaterThan(stopped.pos.y)
  })

  it('keeps free movement identical when a distant fast vessel changes substep count', () => {
    const a = vessel('a', { speed: 1, targetSpeed: 3 })
    const fast = vessel('b', { pos: { x: 10000, y: 10000, z: 0 }, speed: 100, targetSpeed: 100, maxSpeed: 100 })
    const alone = stepMovementAndCollisions(state([a])).entities.get('a') as ShipEntity
    const fleet = stepMovementAndCollisions(state([a, fast])).entities.get('a') as ShipEntity
    expect(fleet.pos.x).toBeCloseTo(alone.pos.x, 8)
    expect(fleet.speed).toBeCloseTo(alone.speed, 8)
  })

  it('steers an advancing enemy around another ship without treating itself as an obstacle', () => {
    const player = vessel('ship.player', { pos: { x: 9000, y: 1000, z: 0 } })
    const enemy = vessel('enemy', { team: 'enemy', templateId: 'hull.enemy.destroyer.basic' })
    const blocker = vessel('blocker', { team: 'enemy', pos: { x: 1250, y: 1000, z: 0 }, speed: 0, targetSpeed: 0 })
    const alone = generateAiCommands(state([player, enemy]), createRngStreams(1).ai).filter(c => c.actorId === enemy.id)
    expect(alone.some(c => c.type === 'rotate')).toBe(false)
    const crowded = generateAiCommands(state([player, enemy, blocker]), createRngStreams(1).ai).filter(c => c.actorId === enemy.id)
    expect(crowded.some(c => c.type === 'rotate')).toBe(true)
    expect(crowded.find(c => c.type === 'move')!.value).toBeLessThan(enemy.maxSpeed)
  })
})
