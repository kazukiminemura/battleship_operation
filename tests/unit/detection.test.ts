import { describe, expect, it } from 'vitest'
import { systemRatings } from '../../src/game/data/system-ratings'
import { effectiveDetectionRange, enemyCanDetectPlayer, observerRange, radarRange, stepDetection, visualShipRange } from '../../src/game/simulation/detection'
import type { CombatState, Metrics, ShipEntity, WeatherCondition } from '../../src/game/simulation/types'

function makeShip(overrides: Partial<ShipEntity> = {}): ShipEntity {
  return {
    kind: 'ship',
    id: 'ship.player',
    pos: { x: 0, y: 0, z: 0 },
    vel: { x: 0, y: 0, z: 0 },
    angle: 0,
    hp: 100,
    maxHp: 100,
    speed: 0,
    targetSpeed: 0,
    speedLevel: 'stop',
    maxSpeed: 5,
    turnRate: 0.04,
    detectionRange: 2200,
    weapons: [],
    armor: 0,
    team: 'player',
    destroyed: false,
    templateId: 'hull.destroyer.basic',
    ...overrides,
  }
}

function makeState(weather: WeatherCondition, enemyDistance: number): CombatState {
  const player = makeShip()
  const enemy = makeShip({
    id: 'ship.enemy',
    pos: { x: enemyDistance, y: 0, z: 0 },
    team: 'enemy',
    templateId: 'hull.enemy.destroyer.basic',
  })
  const metrics: Metrics = {
    result: 'none',
    durationTicks: 0,
    playerDamageTaken: 0,
    playerAmmoSpent: 0,
    hitCountByWeapon: {},
    shotCountByWeapon: {},
    damageByWeapon: {},
    enemiesDestroyed: 0,
  }
  return {
    tick: 0,
    stage: 1,
    stageName: 'Test Stage',
    maxStage: 10,
    weather,
    mapObstacles: [],
    entities: new Map([
      [player.id, player],
      [enemy.id, enemy],
    ]),
    eventLog: [],
    missionResult: 'none',
    metrics,
    detectedByPlayer: new Set<string>(),
    radarLocks: new Map(),
    enemyContacts: new Map(),
  }
}

describe('detection visibility', () => {
  it('uses weather visibility distances for clear and rain, and current ship range at night', () => {
    expect(effectiveDetectionRange(2200, 'clear')).toBe(20000)
    expect(effectiveDetectionRange(2200, 'rain')).toBe(5000)
    expect(effectiveDetectionRange(8000, 'night')).toBe(5000)
    expect(effectiveDetectionRange(2200, 'night')).toBe(2200)
  })

  it.each([
    ['hull.enemy.boat', 4200],
    ['hull.enemy.destroyer.basic', 11840],
    ['hull.enemy.battleship', 20000],
  ] as const)('recognizes %s up to its clear-weather limit on both teams', (templateId, distance) => {
    const state = makeState('clear', distance)
    const observer = state.entities.get('ship.player') as ShipEntity
    const target = state.entities.get('ship.enemy') as ShipEntity
    target.templateId = templateId
    expect(stepDetection(state).detectedByPlayer.has(target.id)).toBe(true)
    expect(enemyCanDetectPlayer(observer, target)).toBe(true)
    target.pos.x++
    expect(stepDetection(state).detectedByPlayer.has(target.id)).toBe(false)
    expect(enemyCanDetectPlayer(observer, target)).toBe(false)
  })

  it('limits a low lookout by the horizon and a high lookout by weather', () => {
    const target = makeShip({ templateId: 'hull.enemy.battleship' })
    const boat = makeShip({ templateId: 'hull.enemy.boat' })
    expect(visualShipRange(boat, target, 'clear')).toBeCloseTo(17505.7, 1)
    expect(visualShipRange(target, target, 'clear')).toBe(20000)
    expect(stepDetection(makeState('rain', 5000)).detectedByPlayer.has('ship.enemy')).toBe(true)
    expect(stepDetection(makeState('rain', 5001)).detectedByPlayer.has('ship.enemy')).toBe(false)
  })

  it('only reveals a ship outside rain visibility after a radar sweep, losing it on expiry', () => {
    const state = makeState('rain', 5600)
    const own = state.entities.get('ship.player') as ShipEntity
    own.systems = systemRatings([{ partId: 'part.aux.radar' }])
    const waiting = stepDetection({ ...state, tick: 60 })
    expect(waiting.detectedByPlayer.size).toBe(0)
    const seen = stepDetection({ ...waiting, tick: 114 })
    expect(seen.radarLocks.has('ship.enemy')).toBe(true)
    expect(seen.detectedByPlayer.has('ship.enemy')).toBe(true)
    expect(stepDetection({ ...seen, tick: 240 }).detectedByPlayer.size).toBe(0)
  })

  it('keeps the current ship distance at night', () => {
    expect(stepDetection(makeState('night', 2100)).detectedByPlayer.has('ship.enemy')).toBe(true)
    expect(stepDetection(makeState('night', 2300)).detectedByPlayer.has('ship.enemy')).toBe(false)
  })
})

describe('radar contacts', () => {
  it.each([
    [20, 10000], [30, 13000], [40, 16000], [50, 19000], [60, 22000],
    [65, 23500], [70, 25000], [80, 28000], [90, 31000], [100, 35000],
  ])('uses the rated range for %i points by day and night and reduces it in rain', (radar, metres) => {
    const own = makeShip({ systems: { ...systemRatings([]), radar } })
    expect(radarRange(own, 'clear')).toBe(metres)
    expect(radarRange(own, 'night')).toBe(metres)
    expect(radarRange(own, 'rain')).toBe(metres * .8)
    expect(observerRange(own, 'clear')).toBe(Math.max(20000, metres))
  })

  it.each([
    ['hull.enemy.boat', 4000], ['hull.enemy.destroyer.basic', 7000],
    ['hull.enemy.light-cruiser', 8500], ['hull.enemy.battleship', 10000],
    ['hull.enemy.carrier', 10000], ['hull.enemy.light-carrier', 10000],
  ] as const)('loses the lock on %s one metre beyond its radar limit even in visual range', (templateId, limit) => {
    const state = makeState('clear', limit)
    const own = state.entities.get('ship.player') as ShipEntity
    own.systems = systemRatings([{ partId: 'part.aux.radar' }])
    const target = state.entities.get('ship.enemy') as ShipEntity
    target.templateId = templateId
    const locked = stepDetection(state)
    expect(locked.radarLocks.has(target.id)).toBe(true)
    target.pos.x++
    const visible = stepDetection(locked)
    expect(visible.radarLocks.has(target.id)).toBe(false)
    expect(visible.detectedByPlayer.has(target.id)).toBe(true)
  })
})
