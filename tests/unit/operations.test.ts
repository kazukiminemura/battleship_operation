import { systemRatings } from '../../src/game/data/system-ratings'
import { getVeteranLoadout } from './veteran-loadout'
import { expect, it } from 'vitest'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { generateAiCommands } from '../../src/game/simulation/ai'
import { combatStep } from '../../src/game/simulation/combat'
import { deployEscorts, escortCommands, fleetOrderLabel, TRANSPORT_ID } from '../../src/game/simulation/escorts'
import { evaluateObjective } from '../../src/game/simulation/mission'
import { operationBrief, operationStatus, operationTarget, prepareOperation, stepOperation } from '../../src/game/simulation/operations'
import { createRngStreams } from '../../src/game/simulation/random'
import { shipContact } from '../../src/game/simulation/ship-contact'
import { hullTouchesLand } from '../../src/game/simulation/shore-contact'
import { TICKS_PER_SECOND as TPS } from '../../src/game/simulation/ticker'
import { isShip, type CombatState } from '../../src/game/simulation/types'

function start(stage: number) {
  const state = deployEscorts(createInitialState('battleship', stage), ['guard', 'aa', 'torpedo'])
  return prepareOperation({ ...state, tick: 1 }, [])
}

function ship(state: CombatState, id = 'ship.player') {
  const entity = state.entities.get(id)
  if (entity?.kind !== 'ship') throw new Error(id)
  return entity
}

const cycle = { tick: 1, actorId: 'ship.player', type: 'fleet.next' } as const

it('cycles live escort orders and stops movement on hold without cancelling the helm', () => {
  const original = start(5)
  let state = original
  const rng = createRngStreams(11)
  for (const label of ['前衛', '護衛', '待機', '集中', '縦陣', '追従']) {
    state = combatStep(state, [{ ...cycle, tick: state.tick + 1 }], rng, STATIC_DATA)
    expect(fleetOrderLabel(state)).toBe(label)
    expect(ship(state).autoPilot).toBe(true)
    if (label === '待機') expect(escortCommands(state).filter(c => c.type === 'stop')).toHaveLength(3)
  }
  expect(original.fleetOrder).toBeUndefined()
})

it('deploys a separate unarmed transport and prioritizes its loss over a simultaneous victory', () => {
  const state = start(5)
  const cargo = ship(state, TRANSPORT_ID)
  expect(cargo.weapons).toEqual([])
  expect(hullTouchesLand(cargo, cargo.pos.x, cargo.pos.y, state.mapObstacles)).toBe(false)
  for (const other of state.entities.values()) {
    if (isShip(other) && other !== cargo) expect(shipContact(cargo, other)).toBeUndefined()
  }
  state.operation!.ticks = 30 * TPS - 1
  expect(evaluateObjective(stepOperation(state))).toBe('completed')
  cargo.destroyed = true
  for (const e of state.entities.values()) if (isShip(e) && e.team === 'enemy') e.destroyed = true
  expect(evaluateObjective(stepOperation(state))).toBe('failed')
})

it('makes cruisers target the exposed transport even when the flagship is nearer', () => {
  const state = start(5)
  const cargo = ship(state, TRANSPORT_ID)
  const cruiser = [...state.entities.values()].filter(isShip).find(e => e.templateId === 'hull.cruiser.basic')!
  cruiser.pos = { ...ship(state).pos, x: ship(state).pos.x + 260 }
  const shot = generateAiCommands(state, createRngStreams(17).ai).find(c =>
    c.actorId === cruiser.id && c.type === 'fire.slot')
  expect(Math.hypot(shot!.target!.x - cargo.pos.x, shot!.target!.y - cargo.pos.y)).toBeLessThan(250)
})

it('requires continuous reconnaissance but pauses defense when the zone is contested', () => {
  const recon = start(6)
  recon.operation!.ticks = 3 * TPS - 1
  expect(stepOperation(recon).operation?.ticks).toBe(0)
  ship(recon).pos = operationTarget(recon)!
  expect(evaluateObjective(stepOperation(recon))).toBe('completed')
  const defense = start(9)
  defense.operation!.ticks = 25 * TPS - 1
  expect(evaluateObjective(stepOperation(defense))).toBe('completed')
  ship(defense, 'ship.enemy.destroyer.01').pos = ship(defense).pos
  expect(stepOperation(defense).operation?.ticks).toBe(25 * TPS - 1)
})

it('honors the raid deadline and the two distinct fortress objectives', () => {
  const raid = start(8)
  expect(operationBrief(8)).toContain('90秒')
  const runway = raid.entities.get('building.stage8.airfield')
  if (runway?.kind !== 'building') throw new Error('airfield missing')
  runway.destroyed = true
  expect(evaluateObjective(stepOperation({ ...raid, tick: 90 * TPS }))).toBe('completed')
  const late = stepOperation({ ...raid, tick: 90 * TPS + 1 })
  expect(evaluateObjective(late)).toBe('none')
  expect(operationStatus(late)).toContain('施設75%')
  const siege = start(17)
  for (const site of ['command', 'airfield']) {
    const building = siege.entities.get('building.stage17.' + site)
    if (building?.kind !== 'building') throw new Error(site)
    building.destroyed = true
    expect(evaluateObjective(stepOperation(siege))).toBe(site === 'command' ? 'none' : 'completed')
  }
})

it.each([5, 6, 7, 8, 9, 17])('can clear stage %i using the deployed fleet with automatic navigation', stage => {
  const rng = createRngStreams(1704)
  let state = deployEscorts(createInitialState('battleship', stage, getVeteranLoadout('battleship')), ['guard', 'aa', 'torpedo'])
  // The dispersed stage 9 attackers require longer-range coverage to defend the area.
  ship(state).systems = systemRatings([{ partId: stage === 9 ? 'part.aux.radar.mk5' : 'part.aux.radar' }])
  // At combat speed this fleet misses the 90s raid and takes the long
  // route around the cape for the port objective (~22.6 minutes at 26 kt).
  const approachTicks = stage === 8 ? 25 * 60 * TPS : stage === 17 ? 5 * 60 * TPS : 4100
  for (let i = 0; i < approachTicks && !state.extraction && state.missionResult === 'none'; i++) {
    state = combatStep(state, i < 2 ? [{ ...cycle, tick: i + 1 }] : [], rng, STATIC_DATA)
  }
  expect(state.extraction).toBeDefined()
  expect(state.missionResult).toBe('none')
  for (let i = 0; i < 120 * TPS && state.missionResult === 'none'; i++) {
    state = combatStep(state, [], rng, STATIC_DATA)
  }
  expect(state.missionResult, operationStatus(state)).toBe('completed')
}, 120000)

it('keeps mandatory return objectives active after a fleet wipe and marks navigable targets', () => {
  for (const stage of [31, 32, 33, 35, 37, 39, 41, 43, 44, 46, 48, 49, 53, 54, 55, 56]) {
    const state = start(stage)
    expect(operationBrief(stage)).toContain('必須')
    for (const e of state.entities.values()) if (isShip(e) && e.team === 'enemy') e.destroyed = true
    const next = stepOperation(state)
    expect(evaluateObjective(next), 'stage ' + stage).toBe('none')
    const point = operationTarget(next)!
    expect(hullTouchesLand(ship(next), point.x, point.y, next.mapObstacles), 'stage ' + stage).toBe(false)
    if (next.operation?.kind === 'escort') {
      ship(next, TRANSPORT_ID).destroyed = true
      expect(evaluateObjective(stepOperation(next))).toBe('failed')
    }
  }
})

it('can hold one escort while the other two keep station, then regroup', () => {
  const select = { ...cycle, type: 'fleet.select' } as const
  const fleet = prepareOperation(start(5), [select, cycle, cycle, cycle])
  expect(escortCommands(fleet).filter(c => c.type === 'stop').map(c => c.actorId)).toEqual(['ship.escort.1'])
  const all = prepareOperation(fleet, [select, select, select])
  expect(fleetOrderLabel(all)).toBe('個別')
  const next = prepareOperation(all, [cycle])
  expect(fleetOrderLabel(next)).toBe('前衛')
  expect(next.escortOrders).toBeUndefined()
})
