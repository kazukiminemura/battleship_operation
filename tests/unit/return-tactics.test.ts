import { expect, it } from 'vitest'
import { createInitialState, makeShipFromTemplate } from '../../src/game/data/masterdata'
import { generateAiCommands } from '../../src/game/simulation/ai'
import { deployEscorts, escortCommands } from '../../src/game/simulation/escorts'
import { createRngStreams } from '../../src/game/simulation/random'
import { TICKS_PER_SECOND } from '../../src/game/simulation/ticker'
import type { ShipEntity } from '../../src/game/simulation/types'

function encounter(stage: number, distance = 2500) {
  const sea = createInitialState('battleship', stage)
  const leader = sea.entities.get('ship.player') as ShipEntity
  leader.pos = { x: 10000, y: 10000, z: 0 }
  leader.angle = 0
  sea.mapObstacles = []
  sea.entryPath = []
  sea.weather = 'clear'
  sea.entities.clear()
  sea.entities.set(leader.id, leader)
  const state = deployEscorts(sea, ['guard', 'guard', 'guard', 'guard'])
  const escort = (i: number) => state.entities.get('ship.escort.' + i) as ShipEntity
  for (let n = 1; n <= 4; n++) {
    const id = 'ship.enemy.destroyer.0' + n
    state.entities.set(id, makeShipFromTemplate({
      id, templateId: 'hull.enemy.destroyer.basic', team: 'enemy',
      x: leader.pos.x + distance, y: leader.pos.y + (n - 2) * 800, angle: Math.PI,
    }))
  }
  const orders = () => generateAiCommands(state, createRngStreams(42).ai)
  const aim = () => orders().find(c => c.actorId === 'ship.enemy.destroyer.02' && c.type === 'fire.slot')!.target!
  return { state, leader, escort, orders, aim }
}

it('stages the island batteries’ supporting patrols in two waves unless approached', () => {
  const { orders, state } = encounter(38, 5000)
  const held = () => orders().filter(c => c.type === 'stop').length
  expect(held()).toBe(2)
  const sunk = state.entities.get('ship.enemy.destroyer.01') as ShipEntity
  sunk.destroyed = true
  expect(held()).toBe(2)
  expect(orders().some(c => c.actorId === sunk.id)).toBe(false)
  state.tick = 25 * TICKS_PER_SECOND
  expect(held()).toBe(1)
  state.tick = 50 * TICKS_PER_SECOND
  expect(held()).toBe(0)
  expect(encounter(38).orders().filter(c => c.type === 'stop')).toHaveLength(0)
})

it('draws fire with an intervening escort only while visible', () => {
  const { aim, escort } = encounter(40, 3100)
  expect(aim().x).toBeLessThan(10300)
  escort(3).pos.y = 10000
  expect(aim().x).toBeGreaterThan(10400)
  escort(3).destroyed = true
  expect(aim().x).toBeLessThan(10300)
})

it('attacks a visible four-ship screen from the final chapter onward', () => {
  const { aim, escort, state } = encounter(50, 3100)
  expect(aim().x).toBeLessThan(10300)
  state.stage = 51
  expect(aim().x).toBeGreaterThan(10400)
  escort(1).pos.x = 40000
  expect(aim().x).toBeLessThan(10300)
})

it('uses detected threats for the forward screen and closes up at 40% without overriding hold', () => {
  const { state, leader, escort } = encounter(43)
  const turn = (i: number) => escortCommands(state).find(c => c.actorId === escort(i).id && c.type === 'rotate')
  expect(turn(3)).toBeUndefined()
  state.detectedByPlayer.add('ship.enemy.destroyer.02')
  expect(turn(3)?.value).toBeGreaterThan(0)
  expect(turn(1)).toBeUndefined()
  leader.hp = leader.maxHp * .4
  expect(turn(1)?.value).toBeGreaterThan(0)
  state.escortOrders = { [escort(1).id]: 'hold' }
  expect(escortCommands(state)).toContainEqual({ tick: state.tick, actorId: escort(1).id, type: 'stop' })
})
