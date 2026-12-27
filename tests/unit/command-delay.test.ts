import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { systemRatings } from '../../src/game/data/system-ratings'
import { initialProgress, outfitFleet } from '../../src/game/campaign/progress'
import { ranks } from '../../src/game/campaign/rank'
import { commandDelayTicks } from '../../src/game/simulation/command-delay'
import { TICKS_PER_SECOND } from '../../src/game/simulation/ticker'
import { generateAutoFireCommands } from '../../src/game/simulation/player-auto-commands'
import { selectedWeapon, toggleWeaponAutoFire } from '../../src/game/simulation/player-commands'
import { SeededRandom } from '../../src/game/simulation/random'
import { prepareRush } from '../../src/game/simulation/rush'
import type { CombatState, ShipEntity } from '../../src/game/simulation/types'
import { fireWeaponAtSlot, stepWeaponCooldowns } from '../../src/game/simulation/weapons'

const gun = (state: CombatState) => selectedWeapon(state, 0)!

it('adds commander rank once to the deployed ship, shortening automatic fire delays', () => {
  const stats = { systems: { ...systemRatings([]), command: 10 }, turnRate: 40 }
  const mission = createInitialState('destroyer', 1)
  for (const [index, rank] of ranks.entries()) {
    const deployed = outfitFleet(mission, { ...initialProgress(), totalScore: rank.score }, null, stats)
    const player = deployed.entities.get('ship.player') as ShipEntity
    const command = player.systems!.command
    expect(command).toBe(10 + index * 4)
    const waiting = reloadAfterFirstShot(command)
    expect(gun(waiting).autoFireDelayTicks).toBe(commandDelayTicks(command))
    if (index) expect(commandDelayTicks(command)).toBeLessThan(commandDelayTicks(command - 4))
  }
  expect(stats.systems.command).toBe(10)
  stats.systems.command = 98
  const progress = { ...initialProgress(), totalScore: 999_999_999 }
  const capped = outfitFleet(mission, progress, null, stats)
  expect((capped.entities.get('ship.player') as ShipEntity).systems!.command).toBe(100)
  const fallback = outfitFleet(mission, progress)
  expect((fallback.entities.get('ship.player') as ShipEntity).systems!.command).toBe(72)
})

// Combat issues orders before reducing cooldowns. Keep the same target locked throughout.
function nextOrders(state: CombatState) {
  return { ...stepWeaponCooldowns(state), tick: state.tick + 1 }
}

it.each([false, true])('reloads the standard torpedo before applying command delay (research: %s)', researched => {
  const progress = initialProgress()
  if (researched) {
    progress.levels.reload = 2
    progress.specialties = ['torpedo-loader']
  }
  const mission = createInitialState('destroyer', 1, [
    { id: 'weapon.torpedo.533mm.basic', name: '三連装魚雷', type: 'torpedo', ammo: 9, barrels: 3, mount: { x: 0, y: .2 } },
  ], 'hull.destroyer.basic')
  const state = outfitFleet(mission, progress, null, { systems: { ...systemRatings([]), command: 10 }, turnRate: 40 })
  const player = state.entities.get('ship.player') as ShipEntity
  const enemy = state.entities.get('ship.enemy.boat.01') as ShipEntity
  player.angle = 0
  player.weapons[0]!.autoFire = true
  enemy.pos = { ...player.pos, x: player.pos.x + 800 }
  state.detectedByPlayer = new Set([enemy.id])
  state.radarLocks = new Map([[enemy.id, state.tick]])
  let fired = fireWeaponAtSlot(state, player.id, 0, enemy.pos, new SeededRandom(42))
  expect(gun(fired)).toMatchObject({ ammo: 6, cooldownTick: 15 * TICKS_PER_SECOND })
  const reloadTicks = Math.ceil(15 * TICKS_PER_SECOND / (researched ? 1.4 : 1))
  for (let i = 0; i < reloadTicks; i++) {
    expect(gun(fired).cooldownTick).toBeGreaterThan(0)
    fired = nextOrders(fired)
  }
  expect(gun(fired)).toMatchObject({ cooldownTick: 0, autoFireDelayTicks: 27 })
  for (let i = 0; i < 27; i++) {
    expect(generateAutoFireCommands(fired)).toEqual([])
    fired = nextOrders(fired)
  }
  expect(generateAutoFireCommands(fired)).toMatchObject([{ type: 'fire.slot', value: 0 }])
})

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
