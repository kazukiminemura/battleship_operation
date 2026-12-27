import { describe, expect, it } from 'vitest'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { generateAiCommands } from '../../src/game/simulation/ai'
import { stepAircraft } from '../../src/game/simulation/aircraft'
import { combatStep } from '../../src/game/simulation/combat'
import { FLAGSHIP_ID } from '../../src/game/simulation/mission'
import { createRngStreams } from '../../src/game/simulation/random'
import { stepSuperweapon, superweaponMode, superweaponRange } from '../../src/game/simulation/superweapon'
import type { AircraftEntity, CombatState, ShipEntity } from '../../src/game/simulation/types'
import { stepWeaponCooldowns } from '../../src/game/simulation/weapons'

const boss = (s: CombatState) => s.entities.get(FLAGSHIP_ID) as ShipEntity
const planes = (s: CombatState) => [...s.entities.values()].filter(
  (e): e is AircraftEntity => e.kind === 'aircraft' && e.homeId === FLAGSHIP_ID,
)

function damaged(s: CombatState, ratio: number): CombatState {
  const ship = boss(s)
  const entities = new Map(s.entities)
  entities.set(ship.id, { ...ship, hp: ship.maxHp * ratio, destroyed: ratio === 0 })
  return { ...s, entities }
}

describe('phase-ending superweapons', () => {
  it('alternates eight seconds of high-speed attack and four seconds of recovery', () => {
    const start = createInitialState('destroyer', 10)
    expect(boss(start).superweapon).toBe('疾風')
    expect(superweaponMode(10, 1, 239)).toBe('dash')
    const slow = combatStep({ ...start, tick: 239 }, [], createRngStreams(1), STATIC_DATA)
    expect(boss(slow).maxSpeed).toBeLessThan(boss(start).maxSpeed)
    expect(superweaponRange(boss(slow), slow)).toBeGreaterThan(superweaponRange(boss(start), start)!)
    const fast = stepSuperweapon({ ...slow, tick: 360 })
    expect(boss(fast).maxSpeed).toBe(boss(start).maxSpeed)
  })

  it('launches two planes at a time, caps at four and stops at half health', () => {
    const start = createInitialState('destroyer', 50)
    expect(boss(start).superweapon).toBe('天蓋')
    const pair = combatStep({ ...start, tick: 89 }, [], createRngStreams(1), STATIC_DATA)
    expect(planes(start)).toHaveLength(0)
    expect(planes(pair)).toHaveLength(2)
    expect(planes(pair).map(p => p.airframe)).toEqual(['attacker', 'fighter'])
    const airborne = stepAircraft({ ...pair, tick: 140 })
    expect(planes(airborne).map(p => Math.round(Math.hypot(p.vel.x, p.vel.y)))).toEqual([12, 13])
    expect(pair.eventLog.filter(e => e.sourceId === FLAGSHIP_ID && e.type === 'entity.spawned')).toHaveLength(2)
    expect(planes(stepSuperweapon(pair))).toHaveLength(2)
    const next = { ...pair, tick: 450 }
    const four = stepSuperweapon(damaged(next, .51))
    expect(planes(four)).toHaveLength(4)
    expect(planes(stepSuperweapon({ ...four, tick: 810 }))).toHaveLength(4)
    expect(planes(stepSuperweapon(damaged(next, .5)))).toHaveLength(2)
    expect(planes(stepSuperweapon(damaged(next, 0)))).toHaveLength(2)
  })

  it('lets airborne bombers attack once and return to the moving ship', () => {
    const start = createInitialState('destroyer', 50)
    const player = start.entities.get('ship.player') as ShipEntity
    const carrier = boss(start)
    const entities = new Map<string, ShipEntity>([[carrier.id, carrier],
      [player.id, { ...player, pos: { ...carrier.pos, x: carrier.pos.x + 1400 } }]])
    let state = stepSuperweapon({ ...start, tick: 90, entities })
    for (let tick = 91; tick < 700; tick++) {
      state.entities.set(carrier.id, { ...carrier, pos: { ...carrier.pos, x: carrier.pos.x - tick } })
      state = stepAircraft({ ...state, tick })
    }
    expect(state.eventLog.filter(e => e.weaponId === 'weapon.aircraft.bomb')).toHaveLength(2)
    expect(planes(state)).toHaveLength(0)
  })

  it('trades armor for faster main guns, then close-range torpedoes without resetting ammunition', () => {
    const first = createInitialState('destroyer', 30)
    expect(boss(first).superweapon).toBe('大和城')
    const torpedo = boss(first).weapons.find(w => w.type === 'torpedo')!
    torpedo.cooldownTick = 100
    torpedo.ammo = 3
    const mid = stepSuperweapon(damaged(first, .7))
    const last = stepSuperweapon(damaged(mid, .35))
    expect(boss(first).armor).toBeGreaterThan(boss(mid).armor)
    expect(boss(mid).armor).toBeGreaterThan(boss(last).armor)
    expect(boss(first).weapons.find(w => w.type === 'missile')!.reloadRate).toBeGreaterThan(1)
    expect(boss(mid).weapons.find(w => w.type === 'gun')!.reloadRate).toBeGreaterThan(1)
    expect(boss(last).weapons.find(w => w.type === 'secondary')!.reloadRate).toBeGreaterThan(1)
    expect(boss(stepWeaponCooldowns(last)).weapons.find(w => w.type === 'torpedo')).toMatchObject({ ammo: 3, cooldownTick: 85 })
    expect(torpedo.cooldownTick).toBe(100)
    expect(stepSuperweapon(last)).toBe(last)
  })

  it('leaves other flagships alone', () => {
    const normal = createInitialState('destroyer', 21)
    expect(boss(normal).superweapon).toBeUndefined()
    expect(stepSuperweapon(normal)).toBe(normal)
  })
})

describe('escort screening', () => {
  it.each([
    [1000, 750, false, 'escort'],
    [1000, 800, false, 'flagship'],
    [2400, 2000, false, 'flagship'], // Both ships now lie inside the 46 cm battery's range.
    [12000, 11000, false, 'escort'], // Only the escort is within the destroyer recognition limit.
    [1000, 500, true, 'flagship'],
  ] as const)('selects a reachable %s / %s (escort sunk = %s) → %s', (flagRange, escortRange, destroyed, expected) => {
    const s = createInitialState('destroyer', 21)
    const enemy = boss(s)
    const ship = s.entities.get('ship.player') as ShipEntity
    const flag = { ...ship, pos: { ...enemy.pos, x: enemy.pos.x + flagRange } }
    const escort = { ...ship, id: 'ship.escort.1', destroyed, pos: { ...enemy.pos, x: enemy.pos.x - escortRange } }
    const entities = new Map([escort, flag, enemy].map(e => [e.id, e]))
    const commands = generateAiCommands({ ...s, weather: 'clear', entities }, createRngStreams(42).ai)
    const gun = commands.find(c => c.type === 'fire.slot' && c.value === 0)!
    expect(Math.sign(gun.target!.x - enemy.pos.x)).toBe(expected === 'escort' ? -1 : 1)
  })
})
