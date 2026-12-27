import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { movementScale, stepMovement } from '../../src/game/simulation/movement'
import { generateAutoFireCommands } from '../../src/game/simulation/player-auto-commands'
import { stepProjectiles } from '../../src/game/simulation/projectiles'
import { SeededRandom } from '../../src/game/simulation/random'
import { TICKS_PER_SECOND } from '../../src/game/simulation/ticker'
import type { ShipEntity } from '../../src/game/simulation/types'
import { fireWeaponAtSlot } from '../../src/game/simulation/weapons'

it('ramps up to 25 knots over 56 ticks and covers 135 m per second on the opening charts', () => {
  for (const stage of [1, 2, 3, 4]) {
    const state = createInitialState('destroyer', stage)
    const ship = state.entities.get('ship.player') as ShipEntity
    state.entities = new Map([[ship.id, ship]])
    state.mapObstacles = []
    Object.assign(ship, { speed: 0, targetSpeed: 2.5, maxSpeed: 2.5, angle: 0 })
    expect(movementScale(state)).toBe(stage <= 3 ? 1.8 : 1.5)
    const first = stepMovement(state, 30).entities.get(ship.id) as ShipEntity
    expect(first.speed).toBeCloseTo(stage <= 3 ? 1.35 : 2.5)
    const full = stepMovement(state, 56)
    const end = stepMovement(full, 30).entities.get(ship.id) as ShipEntity
    expect(end.pos.x - (full.entities.get(ship.id) as ShipEntity).pos.x).toBeCloseTo(stage <= 3 ? 135 : 112.5)
  }
})

function practice(range: number, seed: number, id?: string, barrels = 1) {
  const state = createInitialState()
  const ship = state.entities.get('ship.player') as ShipEntity
  state.entities = new Map([[ship.id, ship]])
  state.mapObstacles = []
  ship.angle = 0
  const gun = ship.weapons[0]
  if (!gun) throw new Error('Missing starter gun')
  ship.weapons = [{ ...gun, id: id ?? gun.id, mounts: undefined, barrels, mount: { x: 0, y: 0 },
    muzzle: { heightM: 0, extensionM: 0 } }]
  const target = { ...ship.pos, x: ship.pos.x + range }
  const rng = new SeededRandom(seed)
  const fired = fireWeaponAtSlot(state, ship.id, 0, target, rng)
  const shell = [...fired.entities.values()].find(e => e.kind === 'projectile')
  if (!shell?.targetPos) throw new Error('Missing landing point')
  const point = shell.targetPos
  return { fired, shell, rng, along: point.x - target.x, across: point.y - target.y }
}

function expectLanding({ shell, fired, rng }: ReturnType<typeof practice>) {
  let state = fired
  for (let tick = 1; tick < shell.lifetime; tick++) state = stepProjectiles(state, rng)
  expect(state.entities.has(shell.id)).toBe(true)
  state = stepProjectiles(state, rng)
  expect(state.eventLog.find(event => event.type === 'weapon.missed')?.position).toEqual(shell.targetPos)
}

it('stops a fast patrol round at 950 m without overshooting the last partial step', () => {
  const shot = practice(950, 42, 'weapon.gun.40mm.boat')
  expect(Math.hypot(shot.shell.vel.x, shot.shell.vel.y)).toBeCloseTo(840 / TICKS_PER_SECOND)
  expectLanding(shot)
})

it('holds automatic fire when a receding ship will leave gun range before impact', () => {
  const state = createInitialState()
  const ship = state.entities.get('ship.player') as ShipEntity
  ship.angle = 0
  ship.weapons = [{ ...ship.weapons[0]!, autoFire: true, mounts: undefined, mount: { x: 0, y: 0 },
    muzzle: { heightM: 0, extensionM: 0 } }]
  const enemy: ShipEntity = { ...ship, id: 'ship.enemy', team: 'enemy',
    pos: { ...ship.pos, x: ship.pos.x + 13912 }, vel: { x: 0, y: 0, z: 0 } }
  state.entities = new Map([[ship.id, ship], [enemy.id, enemy]])
  state.entryPath = []
  state.detectedByPlayer.add(enemy.id)
  state.radarLocks = new Map([[enemy.id, state.tick]])
  expect(generateAutoFireCommands(state)).toHaveLength(1)
  enemy.vel.x = 5
  expect(generateAutoFireCommands(state)).toHaveLength(0)
})

it('fans out 10 cm L/45 triple salvos at 840 m without slowing the shells', () => {
  const widths = Array.from({ length: 128 }, (_, seed) => {
    const { fired } = practice(840, seed + 1, 'weapon.gun.100mm.l45', 3)
    const shells = [...fired.entities.values()].filter(e => e.kind === 'projectile')
    expect(shells).toHaveLength(3)
    const ys = shells.map(shell => {
      expect(Math.hypot(shell.vel.x, shell.vel.y)).toBeCloseTo(840 / TICKS_PER_SECOND)
      return shell.targetPos!.y
    })
    return Math.max(...ys) - Math.min(...ys)
  }).sort((a, b) => a - b)
  expect(widths[64]).toBeGreaterThan(20)
  expect(widths[64]).toBeLessThan(32)
})

it('spreads starter rounds on both axes, widening with range and stopping at maximum reach', () => {
  for (const [range, width, depth] of [[300, 13, 11], [900, 41, 33]] as const) {
    const samples = Array.from({ length: 256 }, (_, seed) => practice(range, seed))
    for (const [axis, limit] of [['across', width], ['along', depth]] as const) {
      const errors = samples.map(sample => sample[axis])
      expect(Math.min(...errors)).toBeLessThan(-limit * .7)
      expect(Math.max(...errors)).toBeGreaterThan(limit * .7)
      expect(Math.max(...errors.map(Math.abs))).toBeLessThan(limit)
    }
  }
  for (let seed = 0; seed < 32; seed++) {
    const { across, along } = practice(15000, seed)
    expect(Math.hypot(15000 + along, across)).toBeLessThanOrEqual(13913.00001)
  }
})

it('lands on the seeded point without overshooting on the last tick', () => {
  const shot = practice(600, 42)
  const { shell } = shot
  expect(shell.lifetime).toBe(25)
  expect(shell.targetPos).toEqual(practice(600, 42).shell.targetPos)
  expect(shell.damage).toBeGreaterThanOrEqual(31)
  expect(shell.damage).toBeLessThanOrEqual(41)
  expect(Math.hypot(shell.vel.x, shell.vel.y)).toBeCloseTo(720 / TICKS_PER_SECOND)
  expectLanding(shot)
})

it('reaches beyond the old map edge and lands within the 46 cm surface range', () => {
  const shot = practice(50000, 42, 'weapon.gun.460mm.l45')
  const { shell, fired } = shot
  const ship = fired.entities.get('ship.player') as ShipEntity
  const target = shell.targetPos!
  const distance = Math.hypot(target.x - ship.pos.x, target.y - ship.pos.y)
  expect(distance).toBeGreaterThan(41000)
  expect(distance).toBeLessThanOrEqual(42030)
  expectLanding(shot)
})
