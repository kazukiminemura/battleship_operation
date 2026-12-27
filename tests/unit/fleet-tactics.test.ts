import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { systemRatings } from '../../src/game/data/system-ratings'
import { generateAiCommands, generateAutoPilotCommands } from '../../src/game/simulation/ai'
import { stepDetection } from '../../src/game/simulation/detection'
import { deployEscorts, escortCommands } from '../../src/game/simulation/escorts'
import { FLAGSHIP_ID } from '../../src/game/simulation/mission'
import { createRngStreams } from '../../src/game/simulation/random'
import { shipImpact } from '../../src/game/simulation/ship-impact'
import { superweaponMode } from '../../src/game/simulation/superweapon'
import type { ShipEntity } from '../../src/game/simulation/types'

function openWater() {
  const state = createInitialState('destroyer', 11)
  const player = state.entities.get('ship.player') as ShipEntity
  const enemy = state.entities.get('ship.enemy.destroyer.03') as ShipEntity
  player.pos = { x: 5000, y: 5000, z: 0 }
  player.angle = 0
  enemy.pos = { x: 9000, y: 500, z: 0 }
  state.entities = new Map([[player.id, player], [enemy.id, enemy]])
  state.mapObstacles = []
  return { state, player, enemy }
}

it('steers by the last reported contact, never the current position outside night visibility', () => {
  const { state, enemy } = openWater()
  state.weather = 'night'
  const turn = () => generateAutoPilotCommands(stepDetection(state)).find(c => c.type === 'rotate')?.value
  expect(turn()).toBeGreaterThan(0)
  state.enemyContacts.set(enemy.id, { pos: { ...enemy.pos }, tick: 0 })
  enemy.pos.y = 9000
  expect(turn()).toBeLessThan(0)
  state.tick = 181
  expect(turn()).toBeGreaterThan(0)
})

it('holds a reserve until its attack wave or close contact', () => {
  const { state, enemy } = openWater()
  state.weather = 'clear'
  const orders = () => generateAiCommands(state, createRngStreams(1).ai).map(c => c.type)
  expect(orders()).toEqual(['stop'])
  state.tick = 540
  expect(orders()).toContain('move')
  state.tick = 1
  enemy.pos = { x: 6000, y: 5000, z: 0 }
  expect(orders()).toContain('fire.slot')
})

it('concentrates escort fire on the leader’s nearest contact and forms a column astern', () => {
  const { state, player, enemy } = openWater()
  player.systems = systemRatings([{ partId: 'part.aux.radar' }])
  enemy.pos = { x: 5650, y: 5000, z: 0 }
  const other = { ...enemy, id: 'other', pos: { x: 5600, y: 4500, z: 0 } }
  state.entities.set(other.id, other)
  state.radarLocks.set(other.id, state.tick)
  const fleet = stepDetection(deployEscorts(state, ['guard']))
  const targets = () => escortCommands(fleet).filter(c => c.type === 'fire.slot').map(c => c.target)
  expect(targets()).toContainEqual(other.pos)
  fleet.fleetOrder = 'focus'
  expect(targets()).toContainEqual(enemy.pos)
  expect(targets()).not.toContainEqual(other.pos)
  fleet.fleetOrder = 'column'
  expect(escortCommands(fleet).find(c => c.type === 'rotate')?.value).toBeGreaterThan(0)
})

it.each([
  [10, 10, '機関', 'recover'],
  [20, 0, '飛行甲板', 'grounded'],
  [30, -10, '誘導弾発射機', 'gun'],
] as const)('disables the weak point on %i with a penetrating hit', (stage, vx, part, mode) => {
  const ship = createInitialState('battleship', stage).entities.get(FLAGSHIP_ID) as ShipEntity
  ship.angle = 0
  const hit = shipImpact(ship, {
    kind: 'projectile', id: 'test', pos: { ...ship.pos }, vel: { x: vx, y: vx ? 0 : 10, z: 0 },
    ownerId: 'ship.player', weaponType: 'gun', weaponId: 'weapon.gun.460mm',
    damage: 240, lifetime: 1, initialLifetime: 1, maxHeight: 0, destroyed: false,
  }, 24)
  expect(hit.brokenSection).toBe(part)
  expect(ship.brokenSection).toBeUndefined()
  expect(superweaponMode(stage, hit.hp / hit.maxHp, 1, hit.brokenSection)).toBe(mode)
  if (stage === 30) expect(hit.weapons.find(w => w.type === 'missile')?.ammo).toBe(0)
})

it('escalates second-half bosses through distinct attack sequences', () => {
  expect(superweaponMode(40, .4, 1)).toBe('torpedo')
  expect(superweaponMode(50, .5, 1)).toBe('missile')
  expect([1, .8, .55, .35].map(hp => superweaponMode(60, hp, 1))).toEqual(['launch', 'missile', 'gun', 'torpedo'])
})

it('preserves direct-hit sectors for the debrief, including the fatal shot', () => {
  const player = createInitialState().entities.get('ship.player') as ShipEntity
  const ship = { ...player, angle: 0, hp: 100, armor: 0 }
  const shot = { pos: { ...ship.pos, y: ship.pos.y - 70 }, vel: { x: 0, y: 1, z: 0 },
    weaponType: 'gun', damage: 40 } as Parameters<typeof shipImpact>[1]
  const damaged = shipImpact(ship, shot, 100)
  expect(damaged.directHits).toEqual({ 左舷: 40 })
  const sunk = shipImpact(damaged, { ...shot, pos: { ...ship.pos, x: ship.pos.x + 80 }, damage: 200 }, 100)
  expect(sunk.directHits).toEqual({ 左舷: 40, 艦首: 60 })
  expect(ship.directHits).toBeUndefined()
})
