import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { systemRatings } from '../../src/game/data/system-ratings'
import { generateAutoFireCommands } from '../../src/game/simulation/player-auto-commands'
import { selectedWeapon, toggleWeaponAutoFire } from '../../src/game/simulation/player-commands'
import { SeededRandom } from '../../src/game/simulation/random'
import { prepareRush } from '../../src/game/simulation/rush'
import type { CombatState, ShipEntity } from '../../src/game/simulation/types'
import { fireWeaponAtSlot, stepWeaponCooldowns } from '../../src/game/simulation/weapons'

const gun = (state: CombatState) => selectedWeapon(state, 0)!

// Combat issues orders before reducing cooldowns. Keep the same target locked throughout.
function nextOrders(state: CombatState) {
  return { ...stepWeaponCooldowns(state), tick: state.tick + 1 }
}

function reloadAfterFirstShot(command: number, reloadRate = 1, type: 'gun' | 'aa' = 'gun') {
  const state = createInitialState()
  const player = state.entities.get('ship.player') as ShipEntity
  const enemy = state.entities.get('ship.enemy.boat.01') as ShipEntity
  player.angle = 0
  player.systems = { ...systemRatings([]), command }
  const weapon = player.weapons.find(w => w.type === type)!
  player.weapons = [{ ...weapon, autoFire: true, reloadRate }]
  enemy.pos = { ...player.pos, x: player.pos.x + 800 }
  state.entities = new Map([[player.id, player], [enemy.id, enemy]])
  state.detectedByPlayer = new Set([enemy.id])
  state.radarLocks = new Map([[enemy.id, state.tick]])

  const orders = generateAutoFireCommands(state)
  expect(orders).toMatchObject([{ type: 'fire.slot', value: 0 }])
  let fired = fireWeaponAtSlot(state, player.id, 0, orders[0]!.target!, new SeededRandom(42))
  const reloadTicks = Math.ceil(gun(fired).cooldownTick / reloadRate)
  expect(reloadTicks).toBeGreaterThan(0)
  for (let i = 0; i < reloadTicks; i++) {
    expect(gun(fired).cooldownTick).toBeGreaterThan(0)
    expect(generateAutoFireCommands(fired)).toEqual([])
    fired = nextOrders(fired)
  }
  expect(gun(fired).cooldownTick).toBe(0)
  return fired
}

it.each([
  [0, 30, 1], [50, 15, 1], [99, 1, 1], [100, 0, 1], [50, 15, 1.5],
] as const)('command %i waits %i ticks after reload at rate %s', (command, ticks, rate) => {
  let state = reloadAfterFirstShot(command, rate)
  for (let i = 0; i < ticks; i++) {
    expect(generateAutoFireCommands(state)).toEqual([])
    state = nextOrders(state)
  }
  expect(generateAutoFireCommands(state)).toMatchObject([{ type: 'fire.slot', value: 0 }])
})

it('allows manual fire immediately after reload during the automatic hold', () => {
  const ready = reloadAfterFirstShot(0)
  expect(generateAutoFireCommands(ready)).toEqual([])
  const target = (ready.entities.get('ship.enemy.boat.01') as ShipEntity).pos
  const fired = fireWeaponAtSlot(ready, 'ship.player', 0, target, new SeededRandom(43))
  expect(gun(fired).ammo).toBeLessThan(gun(ready).ammo)
  expect(gun(fired).cooldownTick).toBeGreaterThan(0)
})

it('keeps the hold when auto is toggled but allows a forced rush', () => {
  const ready = reloadAfterFirstShot(50)
  const toggled = toggleWeaponAutoFire(toggleWeaponAutoFire(ready, 0), 0)
  expect(gun(toggled).autoFire).toBe(true)
  expect(generateAutoFireCommands(toggled)).toEqual([])
  const rushed = prepareRush(toggled, [{ tick: ready.tick, actorId: 'ship.player', type: 'rush' }])
  expect(generateAutoFireCommands(rushed)).toMatchObject([{ type: 'fire.slot', value: 0 }])
})

it('keeps automatic AA on the command timer even during a forced salvo', () => {
  let state = reloadAfterFirstShot(90, 1, 'aa')
  for (let i = 0; i < 3; i++) {
    expect(generateAutoFireCommands(state, true)).toEqual([])
    state = nextOrders(state)
  }
  expect(generateAutoFireCommands(state, true)).toMatchObject([{ type: 'fire.slot', value: 0 }])
})
