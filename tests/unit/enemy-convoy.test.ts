import { expect, it } from 'vitest'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { generateAiCommands } from '../../src/game/simulation/ai'
import { combatStep } from '../../src/game/simulation/combat'
import { createRngStreams } from '../../src/game/simulation/random'
import { TICKS_PER_SECOND } from '../../src/game/simulation/ticker'
import type { CombatState, ShipEntity } from '../../src/game/simulation/types'

function enemies(state: CombatState, template: string) {
  return [...state.entities.values()].filter((ship): ship is ShipEntity =>
    ship.kind === 'ship' && ship.team === 'enemy' && ship.templateId === template)
}

it.each(['hull.enemy.boat', 'hull.enemy.patrol'])('%s maneuvers and fires at close range', template => {
  const state = createInitialState()
  const player = state.entities.get('ship.player') as ShipEntity
  const enemy = enemies(state, template)[0]!
  player.pos = { ...enemy.pos, y: enemy.pos.y + 600 }
  const orders = generateAiCommands(state, createRngStreams(1).ai).filter(c => c.actorId === enemy.id)
  expect(orders.some(c => c.type === 'move' && (c.value ?? 0) > 0)).toBe(true)
  expect(orders.some(c => c.type === 'fire.slot')).toBe(true)
})

it('keeps the screen alongside the westbound convoy while the player stays away', () => {
  let state = createInitialState('destroyer', 3)
  const rng = createRngStreams(3)
  const player = state.entities.get('ship.player') as ShipEntity
  player.pos = { x: 13500, y: 2200, z: 0 }
  player.autoPilot = false
  player.weapons = []
  const start = enemies(state, 'hull.enemy.transport')
  expect(start).toHaveLength(3)
  for (let tick = 0; tick < 10 * TICKS_PER_SECOND; tick++) {
    state = combatStep(state, [], rng, STATIC_DATA)
  }
  const escorts = enemies(state, 'hull.enemy.destroyer.basic')
  expect(escorts).toHaveLength(2)
  for (const freight of start) {
    const ship = state.entities.get(freight.id) as ShipEntity
    expect(ship.pos.x).toBeLessThan(freight.pos.x - 300)
    expect(ship.pos.y).toBeCloseTo(freight.pos.y)
    expect(escorts.some(e => Math.hypot(e.pos.x - ship.pos.x, e.pos.y - ship.pos.y) < 1050)).toBe(true)
  }
})

it('sends destroyers to intercept a close threat while freighters continue unarmed', () => {
  const state = createInitialState('destroyer', 3)
  const player = state.entities.get('ship.player') as ShipEntity
  const escort = enemies(state, 'hull.enemy.destroyer.basic')[0]!
  player.pos = { ...escort.pos, y: escort.pos.y - 650 }
  const commands = generateAiCommands(state, createRngStreams(3).ai)
  const orders = (ship: ShipEntity) => commands.filter(c => c.actorId === ship.id)
  expect(orders(escort).some(c => c.type === 'fire.slot')).toBe(true)
  expect(orders(escort).some(c => c.type === 'move' && (c.value ?? 0) > 2)).toBe(true)
  for (const ship of enemies(state, 'hull.enemy.transport')) {
    expect(ship.weapons).toHaveLength(0)
    expect(orders(ship).map(c => c.type)).toEqual(['move'])
  }
})
