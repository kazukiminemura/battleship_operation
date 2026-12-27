import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { systemRatings } from '../../src/game/data/system-ratings'
import { generateAiCommands } from '../../src/game/simulation/ai'
import { deployEscorts, escortCommands } from '../../src/game/simulation/escorts'
import { stepProjectiles } from '../../src/game/simulation/projectiles'
import { SeededRandom } from '../../src/game/simulation/random'
import type { ProjectileEntity, ShipEntity } from '../../src/game/simulation/types'
import { fireWeaponAtSlot } from '../../src/game/simulation/weapons'

function exercise() {
  const state = createInitialState()
  const player = state.entities.get('ship.player') as ShipEntity
  const enemy = state.entities.get('ship.enemy.boat.01') as ShipEntity
  state.entities = new Map([[player.id, player], [enemy.id, enemy]])
  state.weather = 'clear'
  state.mapObstacles = []
  player.angle = 0
  player.pos = { x: 5000, y: 5000, z: 0 }
  enemy.pos = { x: 5800, y: 5000, z: 0 }
  player.systems = systemRatings([])
  return { state, player, enemy }
}

function shoot(state: ReturnType<typeof createInitialState>, ship: ShipEntity, distance = 800) {
  const target = { ...ship.pos, x: ship.pos.x + distance }
  const fired = fireWeaponAtSlot(state, ship.id, 0, target, new SeededRandom(77))
  const shots = [...fired.entities.values()].filter(e => e.kind === 'projectile')
  return shots.map(p => ({ angle: Math.atan2(p.vel.y, p.vel.x), damage: p.damage }))
}

it('reduces long range gun spread with radar without changing close range shots or damage', () => {
  const { state, player } = exercise()
  const gun = player.weapons[0]!
  gun.mount = { x: 0, y: 0 }
  gun.mounts = undefined
  gun.barrels = 1
  const close = shoot(state, player, 300)
  const far = shoot(state, player, 13000)[0]!
  let error = Math.abs(far.angle)
  for (const radar of [20, 60, 100]) {
    player.systems!.radar = radar
    expect(shoot(state, player, 300)).toEqual(close)
    const shot = shoot(state, player, 13000)[0]!
    expect(shot.damage).toBe(far.damage)
    expect(Math.abs(shot.angle)).toBeLessThan(error)
    error = Math.abs(shot.angle)
  }
})

it('narrows seeded gun dispersion without changing damage rolls or concentrating a single barrel', () => {
  const { state, player } = exercise()
  const gun = player.weapons[0]!
  gun.mount = { x: 0, y: 0 }
  gun.mounts = undefined
  gun.barrels = 2
  const base = shoot(state, player)
  expect(base).toHaveLength(2)
  expect(base[0]!.angle).not.toBe(0)
  player.systems = systemRatings([{ partId: 'part.aux.radio-sight.mk1' }, { partId: 'part.aux.fire-delay.mk1' }])
  expect(shoot(state, player)[0]!.angle).toBeCloseTo(base[0]!.angle * .9 * Math.sqrt(.9), 9)
  player.systems = systemRatings([])
  player.systems!.accuracy = 100
  expect(shoot(state, player)[0]!.angle).toBeCloseTo(base[0]!.angle / 2, 9)
  player.systems!.concentration = 100
  const tight = shoot(state, player)
  expect(tight.map(p => p.damage)).toEqual(base.map(p => p.damage))
  expect(tight[1]!.angle).toBeCloseTo(base[1]!.angle / 4, 9)
  gun.barrels = 1
  expect(shoot(state, player)[0]!.angle).toBeCloseTo(base[0]!.angle / 2 / 1.12, 9)
})

it('uses the flagship command rating for escort station response and gun dispersion', () => {
  const { state, player } = exercise()
  const fleet = deployEscorts(state, ['guard'])
  const escort = fleet.entities.get('ship.escort.1') as ShipEntity
  escort.pos = { x: 4860, y: 4560, z: 0 }
  const speed = () => escortCommands(fleet).find(cmd => cmd.type === 'move')!.value!
  const initial = speed()
  expect(initial).toBeGreaterThan(0)
  const angle = shoot(fleet, escort)[0]!.angle
  player.systems!.command = 100
  expect(speed()).toBeCloseTo(initial * 2)
  expect(shoot(fleet, escort)[0]!.angle).toBeCloseTo(angle / 2, 9)
})

it('jams only enemy missile aim at the equipped target', () => {
  const { state, player, enemy } = exercise()
  enemy.weapons.push({ ...enemy.weapons[0]!, type: 'missile', id: 'weapon.missile.cruise.cl' })
  const errors = () => generateAiCommands(state, new SeededRandom(12))
    .filter(cmd => cmd.type === 'fire.slot')
    .map(cmd => Math.hypot(cmd.target!.x - player.pos.x, cmd.target!.y - player.pos.y))
  const base = errors()
  expect(base.length).toBeGreaterThan(1)
  player.systems!.electronic = 100
  const jammed = errors()
  expect(jammed[0]).toBe(base[0])
  expect(jammed.at(-1)).toBeCloseTo(base.at(-1)! * 2)
})

it.each(['missile', 'aircraft'])('AA control improves interception of a passing %s', target => {
  const { state, player, enemy } = exercise()
  const aa: ProjectileEntity = {
    kind: 'projectile', id: 'aa', ownerId: player.id, weaponType: 'aa', weaponId: 'weapon.aa.20mm.dd',
    pos: { x: 5200, y: 5000, z: 0 }, vel: { x: 100, y: 0, z: 0 }, damage: 10,
    lifetime: 2, initialLifetime: 2, maxHeight: 0, destroyed: false,
  }
  const missile: ProjectileEntity = {
    ...aa, id: 'missile', ownerId: enemy.id, weaponType: 'missile', weaponId: 'weapon.missile.cruise.cl',
    pos: { x: 5250, y: 5050, z: 0 }, vel: { x: -10, y: 0, z: 0 },
  }
  state.entities.set(aa.id, aa)
  if (target === 'missile') state.entities.set(missile.id, missile)
  else state.entities.set(target, {
    kind: 'aircraft', id: target, homeId: 'base', bornTick: 0, phase: 'attack',
    team: 'enemy', destroyed: false, hp: 10, maxHp: 10,
    pos: { ...missile.pos, z: 150 }, vel: missile.vel, angle: 0,
  })
  const after = () => stepProjectiles(state, new SeededRandom(77)).entities.get(target)
  expect(after()).toMatchObject({ destroyed: false })
  player.systems!.aaControl = 100
  expect(after()).toMatchObject({ destroyed: true })
})
