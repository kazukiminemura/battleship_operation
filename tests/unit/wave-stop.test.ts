import { describe, expect, it } from 'vitest'
import { WAVE_CANNON_ID, WAVE_CHARGE_TICKS } from '../../src/game/data/extended-weapons'
import { createInitialState, makeShipFromTemplate, STATIC_DATA } from '../../src/game/data/masterdata'
import { mountedWeapon } from '../../src/game/data/weapon-catalog'
import { WEAPON_SHOP } from '../../src/game/data/weapon-shop'
import { combatStep } from '../../src/game/simulation/combat'
import { stepMovementAndCollisions } from '../../src/game/simulation/movement'
import { createRngStreams } from '../../src/game/simulation/random'
import { shipContact, shipContactDimensions } from '../../src/game/simulation/ship-contact'
import { hullTouchesLand } from '../../src/game/simulation/shore-contact'
import type { CombatState, Command, ShipEntity } from '../../src/game/simulation/types'

const player = (s: CombatState) => s.entities.get('ship.player') as ShipEntity
const target = { x: 7400, y: 5000, z: 0 }

function underway() {
  const wave = WEAPON_SHOP.find(w => w.id === WAVE_CANNON_ID)!
  const gun = mountedWeapon(wave, [{ x: 0, y: -.55, barrels: 1, mountHeight: 0 }], 0)
  const state = createInitialState('battleship', 1, [gun])
  const ship = player(state)
  ship.pos = { x: 5000, y: 5000, z: 0 }
  ship.angle = 0
  ship.autoPilot = ship.weapons[0]!.autoFire = false
  ship.speedLevel = 'cruise'
  ship.speed = ship.targetSpeed = ship.maxSpeed * .7
  const enemy = makeShipFromTemplate({
    id: 'enemy.test', templateId: 'hull.enemy.destroyer.basic', team: 'enemy', x: 9000, y: 8500, angle: 0,
  })
  enemy.weapons = []
  state.mapObstacles = []
  state.entryPath = []
  state.entities = new Map([[ship.id, ship], [enemy.id, enemy]])
  const rng = createRngStreams(14)
  const step = (s: CombatState, ...orders: Omit<Command, 'tick' | 'actorId'>[]) =>
    combatStep(s, orders.map(order => ({ ...order, tick: s.tick + 1, actorId: ship.id })), rng, STATIC_DATA)
  return { state, step }
}

describe('wave charge propulsion lock', () => {
  it('stops before the first movement step, holds through release and resumes from rest', () => {
    const { state, step } = underway()
    const moving = step(state)
    const before = player(moving)
    expect(before.pos.x).toBeGreaterThan(player(state).pos.x)
    before.rudder = before.turnRate
    let s = step(moving, { type: 'fire.slot', target, value: 0 })
    const stopped = {
      pos: before.pos, angle: before.angle, speed: 0, vel: { x: 0, y: 0, z: 0 }, helm: 0, rudder: 0,
      targetSpeed: before.targetSpeed, speedLevel: before.speedLevel,
    }
    for (let tick = 0; tick < WAVE_CHARGE_TICKS; tick++) {
      expect(player(s).weapons[0]!.waveCharge).toBeDefined()
      expect(player(s)).toMatchObject(stopped)
      s = step(s, { type: 'rotate', value: 1 }, { type: 'speed.down' }, { type: 'move', value: -1 })
    }
    expect(player(s).weapons[0]!.waveCharge).toBeUndefined()
    expect(s.metrics.playerAmmoSpent).toBe(1)
    expect(player(s)).toMatchObject(stopped)
    const resumed = player(step(s))
    expect(resumed.speed).toBeGreaterThan(0)
    expect(resumed.speed).toBeLessThan(before.speed)
    expect(resumed.pos.x).toBeGreaterThan(before.pos.x)
    expect(resumed.angle).toBe(before.angle)
  })

  it('ignores autopilot, speed and stop orders until cancellation, including in reverse', () => {
    const { state, step } = underway()
    const ship = player(state)
    ship.speedLevel = 'reverse'
    ship.speed = ship.targetSpeed = -ship.maxSpeed * .3
    let s = step(state, { type: 'fire.slot', target, value: 0 })
    player(s).autoPilot = true
    s = step(s)
    expect(player(s)).toMatchObject({ pos: ship.pos, angle: ship.angle, targetSpeed: ship.targetSpeed, speed: 0 })
    s = step(s, { type: 'stop' }, { type: 'speed.up' })
    expect(player(s)).toMatchObject({ pos: ship.pos, speedLevel: 'reverse', targetSpeed: ship.targetSpeed })
    player(s).weapons[0]!.ammo = 0
    s = step(s)
    expect(player(s).weapons[0]!.waveCharge).toBeUndefined()
    expect(s.metrics.playerAmmoSpent).toBe(0)
    expect(player(step(s)).pos.x).toBeLessThan(ship.pos.x)
  })

  it('holds for any charging slot without bypassing shore clearance', () => {
    const { state } = underway()
    const ship = player(state)
    ship.weapons.push({ ...ship.weapons[0]!, waveCharge: { startedAt: 0, fireAt: WAVE_CHARGE_TICKS, target } })
    expect(player(stepMovementAndCollisions(state))).toMatchObject({ pos: ship.pos, speed: 0 })
    const { length } = shipContactDimensions(ship)
    state.mapObstacles.push({ id: 'rock', x: ship.pos.x + length / 2 + 9, y: ship.pos.y, rx: 10, ry: 50 })
    const cleared = player(stepMovementAndCollisions(state))
    expect(cleared.pos.x).toBeLessThan(ship.pos.x)
    expect(hullTouchesLand(cleared, cleared.pos.x, cleared.pos.y, state.mapObstacles)).toBe(false)
    expect(cleared.speed).toBe(0)
    expect(cleared.targetSpeed).toBe(ship.targetSpeed)
  })

  it('still separates hulls and takes collision damage while stopped', () => {
    const { state, step } = underway()
    const s = step(state, { type: 'fire.slot', target, value: 0 })
    const ship = player(s)
    const enemy = s.entities.get('enemy.test') as ShipEntity
    const contact = (shipContactDimensions(ship).length + shipContactDimensions(enemy).length) / 2
    enemy.pos = { ...ship.pos, x: ship.pos.x - contact - .1 }
    enemy.angle = 0
    enemy.rudder = enemy.helm = 0
    enemy.speed = enemy.targetSpeed = enemy.maxSpeed
    const next = stepMovementAndCollisions(s)
    expect(player(next).hp).toBeLessThan(ship.hp)
    expect(player(next).speed).toBe(0)
    expect(shipContact(player(next), next.entities.get(enemy.id) as ShipEntity)).toBeUndefined()
  })
})
