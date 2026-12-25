import { stepAircraft } from '../../src/game/simulation/aircraft'
import { describe, expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { isShip, type ShipEntity } from '../../src/game/simulation/types'
import { propulsionMix } from '../../src/game/audio/naval-ambience'
import { CombatMusicDirector } from '../../src/game/audio/combat-music'

function player() { return createInitialState('destroyer', 1).entities.get('ship.player') as ShipEntity }

describe('naval propulsion sound', () => {
  it('raises engine pitch and bow wash with actual speed, including astern', () => {
    const ship = player()
    const idle = propulsionMix({ ...ship, speed: 0, targetSpeed: 0 }, 'clear')
    const ahead = propulsionMix({ ...ship, speed: ship.maxSpeed }, 'clear')
    const astern = propulsionMix({ ...ship, speed: -ship.maxSpeed }, 'clear')
    expect(ahead.engineHz).toBeGreaterThan(idle.engineHz)
    expect(idle.washGain).toBe(0)
    expect(ahead.washGain).toBeGreaterThan(idle.washGain)
    expect(astern.washGain).toBe(ahead.washGain)
    expect(propulsionMix({ ...ship, destroyed: true }, 'clear').engineGain).toBe(0)
  })

  it('uses heavier machinery for battleships and rain ambience for rain', () => {
    const ship = player()
    expect(propulsionMix({ ...ship, templateId: 'hull.bb.fast' }, 'clear').engineHz)
      .toBeLessThan(propulsionMix(ship, 'clear').engineHz)
    expect(propulsionMix(ship, 'rain').seaGain).toBeGreaterThan(propulsionMix(ship, 'clear').seaGain)
  })
})

describe('combat music director', () => {
  it('switches for an attacking aircraft only after detection', () => {
    const state = stepAircraft({ ...createInitialState(), tick: 90 })
    const plane = [...state.entities.values()].find(e => e.kind === 'aircraft')
    if (plane?.kind !== 'aircraft') throw new Error('Expected sortie')
    plane.phase = 'attack'
    const director = new CombatMusicDirector()
    expect(director.update(state)).toBe('cruise')
    state.detectedByPlayer.add(plane.id)
    expect(director.update(state)).toBe('normal')
  })

  it('does not reveal an unseen boss and changes on detection', () => {
    const director = new CombatMusicDirector()
    const state = createInitialState('destroyer', 1)
    const ship = player()
    state.entities.set('boss', { ...ship, id: 'boss', team: 'enemy', templateId: 'hull.enemy.boss.dreadnought' })
    state.detectedByPlayer.clear()
    expect(director.update(state)).toBe('cruise')
    state.detectedByPlayer.add('boss')
    expect(director.update(state)).toBe('boss')
    state.detectedByPlayer.clear()
    state.tick += 60
    expect(director.update(state)).toBe('boss')
    state.tick += 181
    expect(director.update(state)).toBe('normal')
    state.detectedByPlayer.add('boss')
    expect(director.update(state)).toBe('boss')
    ;(state.entities.get('boss') as ShipEntity).destroyed = true
    expect(director.update(state)).toBe('normal')
  })

  it('holds engagement through reload and returns to cruise after contact loss', () => {
    const director = new CombatMusicDirector()
    const state = createInitialState('destroyer', 1)
    state.detectedByPlayer.clear()
    for (const entity of state.entities.values()) if (isShip(entity) && entity.team === 'enemy') entity.destroyed = true
    state.tick = 20
    state.eventLog = [{ tick: 20, type: 'weapon.fired', sourceId: 'ship.player' }]
    expect(director.update(state)).toBe('normal')
    state.eventLog = []
    state.tick = 300
    expect(director.update(state)).toBe('normal')
    state.tick = 381
    expect(director.update(state)).toBe('cruise')
    director.reset()
    state.tick = 0
    expect(director.update(state)).toBe('cruise')
  })
})

it('plays the discovery cue before sustained boss combat and releases it on sinking', () => {
  const state = createInitialState('destroyer', 21)
  const boss = state.entities.get('ship.enemy.boss.dreadnought') as ShipEntity
  const director = new CombatMusicDirector()
  state.detectedByPlayer.add(boss.id)
  expect(director.update(state)).toBe('boss')
  state.eventLog = [{ type: 'weapon.fired', sourceId: boss.id, tick: 1 }]
  state.tick = 1
  expect(director.update(state)).toBe('boss')
  state.eventLog = []
  state.tick = 120
  expect(director.update(state)).toBe('bossBattle')
  state.detectedByPlayer.clear()
  state.tick += 30
  expect(director.update(state)).toBe('bossBattle')
  boss.destroyed = true
  expect(director.update(state)).toBe('normal')
})
