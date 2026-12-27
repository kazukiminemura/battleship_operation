import { expect, it } from 'vitest'
import { createInitialState, makeShipFromTemplate } from '../../src/game/data/masterdata'
import { fuelTank } from '../../src/game/data/port'
import { systemRatings } from '../../src/game/data/system-ratings'
import { stepDetection } from '../../src/game/simulation/detection'
import { canAttackSubmarine } from '../../src/game/simulation/anti-submarine'
import { stepCollisions } from '../../src/game/simulation/movement'
import { generateAutoFireCommands } from '../../src/game/simulation/player-auto-commands'
import { stepProjectiles } from '../../src/game/simulation/projectiles'
import { createRngStreams } from '../../src/game/simulation/random'
import { TICKS_PER_SECOND as second } from '../../src/game/simulation/ticker'
import type { ShipEntity, WeaponType } from '../../src/game/simulation/types'

function duel(templateId: string) {
  const state = createInitialState()
  const player = state.entities.get('ship.player') as ShipEntity
  const enemy = makeShipFromTemplate({ id: 'ship.enemy.01', templateId, team: 'enemy', x: 8000, y: 8000, angle: 0 })
  state.entities = new Map([[player.id, player], [enemy.id, enemy]])
  state.mapObstacles = []
  state.entryPath = []
  state.engagementTick = 23
  state.tick = state.engagementTick + 8 * second
  return { state, enemy, player }
}

it('drops radar lock on dive even when sonar continues tracking the submarine', () => {
  const { state, enemy, player } = duel('hull.enemy.submarine')
  player.pos = { ...enemy.pos, x: enemy.pos.x - 230 }
  player.angle = 0
  player.systems = { ...systemRatings([]), sonar: 100, radar: 20 }
  const tubes = player.weapons.find(w => w.type === 'torpedo')!
  player.weapons = [{ ...tubes, id: 'weapon.torpedo.asw.guided', autoFire: true }]
  state.radarLocks.set(enemy.id, state.tick - 1)
  const before = stepDetection({ ...state, tick: state.tick - 1 })
  expect(generateAutoFireCommands(before)).toHaveLength(1)
  const diving = stepDetection({ ...before, tick: state.tick })
  expect(diving.detectedByPlayer.has(enemy.id)).toBe(true)
  expect(diving.radarLocks.has(enemy.id)).toBe(false)
  expect(generateAutoFireCommands(diving)).toEqual([])
  const surfaced = stepDetection({ ...diving, tick: 457 })
  expect(generateAutoFireCommands(surfaced)).toHaveLength(1)
})

function shot(templateId: string, weaponType: WeaponType, weaponId?: string, offset = 0, impactSecond = 8) {
  const { state, player, enemy } = duel(templateId)
  // Schedule the explosion, not the timer's arrival, at the dive boundary.
  const delay = weaponId === 'weapon.torpedo.mine.timer' ? 4 * second : 0
  state.tick = (state.engagementTick ?? 0) + impactSecond * second - delay - 1
  state.entities.set('shot', {
    kind: 'projectile', id: 'shot', ownerId: player.id, weaponType, weaponId,
    pos: { x: 7800, y: 8000 + offset, z: 0 }, vel: { x: 100, y: 0, z: 0 },
    damage: 120, lifetime: 2, initialLifetime: 2, maxHeight: 0, destroyed: false,
  })
  const rng = createRngStreams(12).combat
  const inFlight = stepProjectiles(state, rng)
  expect(inFlight.entities.get(enemy.id)).toMatchObject({ hp: enemy.hp })
  let result = stepProjectiles({ ...inFlight, tick: state.tick + 1 }, rng)
  for (let i = 0; i < delay; i++) {
    expect(result.entities.get(enemy.id)).toMatchObject({ hp: enemy.hp })
    result = stepProjectiles({ ...result, tick: result.tick + 1 }, rng)
  }
  return enemy.hp - (result.entities.get(enemy.id) as ShipEntity).hp
}

it.each(['hull.enemy.submarine', 'hull.enemy.submarine-carrier'])('checks %s dive state on impact, including splash', hull => {
  expect(shot(hull, 'gun', undefined, 0, 12)).toBeGreaterThan(0)
  expect(shot(hull, 'missile', 'weapon.missile.cruise.cl', 55, 12)).toBeGreaterThan(0)
  expect(shot(hull, 'gun')).toBe(0)
  expect(shot(hull, 'missile', 'weapon.missile.cruise.cl', 55)).toBe(0)
  expect(shot(hull, 'missile', 'weapon.missile.asw.missile', 55)).toBeGreaterThan(0)
  expect(shot(hull, 'missile', 'weapon.missile.asw.vls')).toBeGreaterThan(0)
  expect(shot(hull, 'missile', 'weapon.missile.asw.vls.ii')).toBeGreaterThan(0)
  expect(shot(hull, 'aa', 'weapon.aa.sam.hybrid')).toBeGreaterThan(0)
  for (const suffix of ['guided', 'timer', 'contact', 'field']) {
    expect(shot(hull, 'torpedo', `weapon.torpedo.mine.${suffix}`)).toBeGreaterThan(0)
  }
})

it('does not infer a submarine attack from a category or label', () => {
  expect(canAttackSubmarine()).toBe(false)
  for (const id of ['torpedo.533mm.basic', 'missile.cruise.cl', 'aa.sam.vls.ii']) {
    expect(canAttackSubmarine(`weapon.${id}`)).toBe(false)
  }
  expect(shot('hull.enemy.frigate', 'gun')).toBeGreaterThan(0)
})

it('allows the ASW torpedoes, rockets and depth charges to damage diving submarines', () => {
  for (const id of ['torpedo.depth', 'torpedo.depth.ii', 'torpedo.asw.guided', 'torpedo.asw.advanced',
    'torpedo.asw.depth', 'missile.asw.rocket', 'missile.asw.spread', 'missile.asw.new',
    'missile.asw.rocket.ii', 'missile.asw.new.ii']) {
    const type = id.startsWith('torpedo') ? 'torpedo' : 'missile'
    expect(shot('hull.enemy.submarine', type, 'weapon.' + id), id).toBeGreaterThan(0)
  }
})

it.each([true, false])('protects against tank blasts and ramming only while submerged (%s)', submerged => {
  const { state, enemy, player } = duel('hull.enemy.submarine')
  if (!submerged) state.tick--
  state.entities.set('tank', {
    kind: 'building', templateId: fuelTank, id: 'tank', team: 'enemy', pos: { ...enemy.pos },
    hp: 0, maxHp: 100, radius: 20, destroyed: true, blastTick: state.tick,
  })
  const result = stepProjectiles(state, createRngStreams(12).combat)
  expect(result.eventLog.some(e => e.type === 'tank.exploded')).toBe(true)
  expect((result.entities.get(enemy.id) as ShipEntity).hp < enemy.hp).toBe(!submerged)
  player.angle = 0
  player.pos = { ...enemy.pos, y: enemy.pos.y - 1 }
  player.vel = { x: 0, y: 4, z: 0 }
  const collision = stepCollisions(state)
  expect(collision.eventLog.some(e => e.type === 'ship.collision')).toBe(true)
  expect((collision.entities.get(enemy.id) as ShipEntity).hp < enemy.hp).toBe(!submerged)
})
