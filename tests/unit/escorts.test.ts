import { systemRatings } from '../../src/game/data/system-ratings'
import { describe, expect, it } from 'vitest'
import { createInitialState, makeShipFromTemplate, STATIC_DATA } from '../../src/game/data/masterdata'
import { combatStep } from '../../src/game/simulation/combat'
import { stepDetection } from '../../src/game/simulation/detection'
import { deployEscorts, escortCommands } from '../../src/game/simulation/escorts'
import { createRngStreams } from '../../src/game/simulation/random'
import { shipContact } from '../../src/game/simulation/ship-contact'
import { hullTouchesLand } from '../../src/game/simulation/shore-contact'
import { isShip, type CombatState, type ShipEntity } from '../../src/game/simulation/types'

function escorts(state: CombatState) {
  return [...state.entities.values()].filter(isShip).filter(s => s.id.startsWith('ship.escort.'))
}

function openWater(radar = false) {
  const state = createInitialState('destroyer', 1, [])
  const player = state.entities.get('ship.player') as ShipEntity
  if (radar) player.systems = systemRatings([{ partId: 'part.aux.radar' }])
  const enemy = makeShipFromTemplate({
    id: 'enemy', team: 'enemy', templateId: 'hull.destroyer.basic', x: 5960, y: 4850, angle: Math.PI,
  })
  state.mapObstacles = []
  state.entities.clear()
  state.entities.set(player.id, { ...player, pos: { x: 5000, y: 5000, z: 0 }, angle: 0, autoPilot: false })
  state.entities.set(enemy.id, { ...enemy, weapons: [] })
  return deployEscorts(state, ['guard', 'aa', 'torpedo'])
}

describe('escorts', () => {
  it('keeps way on when the torpedo escort has to turn back to its station', () => {
    const fleet = openWater()
    const escort = escorts(fleet)[2]!
    escort.pos = { x: 8000, y: 5000, z: 0 }
    escort.angle = 0
    const orders = escortCommands(fleet).filter(c => c.actorId === escort.id)
    expect(orders.some(c => c.type === 'rotate')).toBe(true)
    expect(orders.find(c => c.type === 'move')?.value).toBeGreaterThan(0)
  })

  it('finds nine separate water berths in every sea and ignores excess requests', () => {
    for (const { stage } of STATIC_DATA.stages) {
      const initial = createInitialState('battleship', stage)
      const fleet = deployEscorts(initial, [
        'guard', 'aa', 'torpedo', 'escort-1', 'escort-2', 'escort-3', 'escort-4', 'escort-5', 'guard', 'aa',
      ])
      expect(escorts(initial)).toHaveLength(0)
      expect(escorts(fleet), String(stage)).toHaveLength(9)
      for (const ship of escorts(fleet)) {
        expect(ship.team).toBe('player')
        expect(hullTouchesLand(ship, ship.pos.x, ship.pos.y, fleet.mapObstacles)).toBe(false)
        for (const other of fleet.entities.values()) {
          if (isShip(other) && other !== ship) expect(shipContact(ship, other)).toBeUndefined()
        }
      }
    }
  })

  it('fires each role’s loadout in combat without damaging allied ships', () => {
    const rng = createRngStreams(1704)
    let fleet = openWater(true)
    expect(escorts(fleet).map(s => s.weapons.map(w => w.type))).toEqual([
      ['gun', 'gun'], ['gun', 'aa'], ['gun', 'torpedo', 'torpedo'],
    ])
    expect(escortCommands(fleet).some(c => c.type === 'fire.slot')).toBe(false)
    fleet.radarLocks.set('enemy', fleet.tick)
    fleet = combatStep(fleet, [], rng, STATIC_DATA)
    const shots = fleet.eventLog.filter(e => e.type === 'weapon.fired')
    expect(new Set(shots.map(e => e.sourceId))).toEqual(new Set(escorts(fleet).map(s => s.id)))
    expect(shots.some(e => e.weaponId?.includes('torpedo'))).toBe(true)
    for (let tick = 0; tick < 100; tick++) fleet = combatStep(fleet, [], rng, STATIC_DATA)
    for (const ship of [...fleet.entities.values()].filter(isShip)) {
      if (ship.team === 'player') expect(ship.hp).toBe(ship.maxHp)
      else expect(ship.hp).toBeLessThan(ship.maxHp)
    }
  })

  it('directs the AA mount at a detected aircraft', () => {
    const fleet = openWater(true)
    const aa = escorts(fleet)[1]!
    const pos = { x: aa.pos.x + 300, y: aa.pos.y, z: 80 }
    fleet.entities.set('plane', {
      kind: 'aircraft', id: 'plane', hp: 10, maxHp: 10, team: 'enemy', angle: 0, destroyed: false,
      phase: 'attack', homeId: 'runway', bornTick: 0, pos, vel: { x: 0, y: 0, z: 0 },
    })
    fleet.radarLocks.set('plane', fleet.tick)
    const fires = escortCommands(stepDetection(fleet)).filter(c => c.type === 'fire.slot')
    expect(fires.find(c => c.actorId === aa.id && c.value === 1)?.target).toEqual(pos)
  })

  it('shares night contacts only from surviving ships and follows a moving leader', () => {
    let fleet = openWater()
    fleet.weather = 'night'
    const enemy = fleet.entities.get('enemy') as ShipEntity
    enemy.pos.x = 7900
    expect(stepDetection(fleet).detectedByPlayer.has(enemy.id)).toBe(true)
    const scout = escorts(fleet)[2]!
    scout.destroyed = true
    scout.hp = 0
    expect(stepDetection(fleet).detectedByPlayer.has(enemy.id)).toBe(false)
    expect(escortCommands(fleet).some(c => c.actorId === scout.id)).toBe(false)
    const start = escorts(fleet)[0]!.pos.x
    const rng = createRngStreams(3)
    for (let tick = 0; tick < 100; tick++) {
      fleet = combatStep(fleet, [{ tick, actorId: 'ship.player', type: 'move', value: 4 }], rng, STATIC_DATA)
    }
    expect(escorts(fleet)[0]!.pos.x).toBeGreaterThan(start + 300)
  })
})
