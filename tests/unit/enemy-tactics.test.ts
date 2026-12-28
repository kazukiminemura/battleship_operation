import { describe, expect, it } from 'vitest'
import { enemyClasses } from '../../src/game/data/enemy-classes'
import { createInitialState, makeShipFromTemplate, STATIC_DATA } from '../../src/game/data/masterdata'
import { systemRatings } from '../../src/game/data/system-ratings'
import { withTurretGeometry } from '../../src/game/rendering/turret-geometry'
import { generateAiCommands } from '../../src/game/simulation/ai'
import { stepAircraft } from '../../src/game/simulation/aircraft'
import { combatStep } from '../../src/game/simulation/combat'
import { stepDetection } from '../../src/game/simulation/detection'
import { createRngStreams } from '../../src/game/simulation/random'
import { TICKS_PER_SECOND as second } from '../../src/game/simulation/ticker'
import type { CombatState, ShipEntity } from '../../src/game/simulation/types'

function duel(role: string, distance = 500) {
  const state = createInitialState('destroyer', 1)
  const player = state.entities.get('ship.player') as ShipEntity
  const enemy = makeShipFromTemplate({ id: 'ship.enemy.01', templateId: `hull.enemy.${role}`,
    team: 'enemy', x: 8000, y: 8000, angle: Math.PI })
  player.pos = { x: 8000 - distance, y: 8000, z: 0 }
  state.entities = new Map([[player.id, player], [enemy.id, enemy]])
  state.mapObstacles = []
  state.weather = 'clear'
  state.stage = 55
  state.entryPath = []
  state.engagementTick = 17
  state.tick = 17
  return { state, enemy, player }
}

const orders = (state: CombatState) => generateAiCommands(state, createRngStreams(42).ai)
const planes = (state: CombatState) => [...state.entities.values()].filter(e => e.kind === 'aircraft')

describe('campaign enemy tactics', () => {
  it.each(enemyClasses)('$label maneuvers and attacks on contact', ({ role }) => {
    const { state } = duel(role)
    const commands = orders(state)
    expect(commands.some(c => c.type === 'move' && Number(c.value) > 0)).toBe(true)
    expect(commands.some(c => c.type === 'fire.slot')).toBe(true)
    expect(orders(state)).toEqual(commands)
  })

  it.each([
    ['laser-cruiser', 'weapon.secondary.research.laser'],
    ['torpedo-destroyer', 'weapon.torpedo.610mm.dd'],
    ['gun-cruiser', 'weapon.gun.406mm.twin.forward'],
    ['armored-guard', 'weapon.gun.152mm.twin'],
  ])('%s fires its primary weapon with deck clearance enabled', (role, weaponId) => {
    const { state, enemy } = duel(role, 950)
    let current = withTurretGeometry(state)
    const rng = createRngStreams(42)
    for (let i = 0; i < 5 * second; i++) {
      current = combatStep(current, [], rng, STATIC_DATA)
      const ship = current.entities.get(enemy.id) as ShipEntity
      if (ship.weapons.some(w => w.id === weaponId && w.ammo < w.maxAmmo)) return
    }
    throw new Error('No shot from ' + weaponId)
  })

  it.each(['submarine', 'submarine-carrier'])('%s dives for four seconds and resurfaces without sonar', role => {
    const { state, enemy, player } = duel(role)
    const visible = stepDetection({ ...state, tick: state.tick + 8 * second - 1 })
    expect(visible.detectedByPlayer.has(enemy.id)).toBe(true)
    const hidden = stepDetection({ ...visible, tick: visible.tick + 1 })
    expect(hidden.detectedByPlayer.has(enemy.id)).toBe(false)
    expect(hidden.enemyContacts.get(enemy.id)?.tick).toBe(visible.tick)
    expect(orders(hidden).some(c => c.type === 'fire.slot')).toBe(false)
    const surfaced = stepDetection({ ...hidden, tick: hidden.tick + 4 * second })
    expect(surfaced.detectedByPlayer.has(enemy.id)).toBe(true)
    expect(orders(surfaced).some(c => c.type === 'fire.slot')).toBe(true)
    const escort = { ...player, id: 'ship.escort', systems: { ...systemRatings([]), sonar: 20 } }
    hidden.entities.set(escort.id, escort)
    expect(stepDetection(hidden).detectedByPlayer.has(enemy.id)).toBe(true)
    hidden.entities.set(escort.id, { ...escort, destroyed: true })
    expect(stepDetection(hidden).detectedByPlayer.has(enemy.id)).toBe(false)
    player.pos.x = enemy.pos.x - 300
    expect(stepDetection(hidden).detectedByPlayer.has(enemy.id)).toBe(true)
  })

  it.each([
    ['light-carrier', 18, 1, 2], ['carrier', 16, 2, 4],
    ['aviation-battleship', 20, 1, 1], ['submarine-carrier', 24, 1, 1],
  ] as const)('%s launches from a living carrier within its own capacity', (role, interval, wave, capacity) => {
    const { state, enemy } = duel(role)
    const launch = { ...state, tick: state.tick + 5 * second }
    expect(planes(stepAircraft({ ...launch, tick: launch.tick - 1 }))).toHaveLength(0)
    const first = stepAircraft(launch)
    expect(planes(first).map(p => p.homeId)).toEqual(Array(wave).fill(enemy.id))
    expect(planes(stepAircraft(first))).toHaveLength(wave)
    const next = stepAircraft({ ...first, tick: first.tick + interval * second })
    expect(planes(next)).toHaveLength(capacity)
    expect(planes(stepAircraft({ ...next, tick: next.tick + interval * second }))).toHaveLength(capacity)
    launch.entities.set(enemy.id, { ...enemy, destroyed: true, hp: 0 })
    expect(planes(stepAircraft(launch))).toHaveLength(0)
  })

  it('an air defense cruiser reserves AA for incoming rounds and intercepts a missile in combat', () => {
    const { state, player, enemy } = duel('aa-cruiser', 1200)
    const aaSlots = (s: CombatState) => orders(s).filter(c => c.type === 'fire.slot' && enemy.weapons[Number(c.value)]?.type === 'aa')
    expect(aaSlots(state)).toHaveLength(0)
    state.entities.set('missile', {
      kind: 'projectile', id: 'missile', weaponType: 'missile', ownerId: player.id,
      pos: { x: 7600, y: 8000, z: 0 }, vel: { x: 10, y: 0, z: 0 },
      lifetime: 75, initialLifetime: 75, maxHeight: 0, damage: 80, destroyed: false,
    })
    expect(aaSlots(state)).toHaveLength(2)
    const rng = createRngStreams(42)
    let current = state
    for (let i = 0; i < 20; i++) {
      current = combatStep(current, [], rng, STATIC_DATA)
      if (current.eventLog.some(e => e.type === 'entity.destroyed' && e.targetId === 'missile')) return
    }
    throw new Error('Missile was not intercepted')
  })
})
