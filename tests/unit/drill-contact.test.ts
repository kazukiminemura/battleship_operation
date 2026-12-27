import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { stepCollisions, stepMovementAndCollisions } from '../../src/game/simulation/movement'
import { shipContactDimensions } from '../../src/game/simulation/ship-contact'
import type { CombatState, ShipEntity } from '../../src/game/simulation/types'
import { createShipVisual } from '../../src/game/rendering/combat-ship-visual'
import { spinDrill } from '../../src/game/rendering/drill-rotation'

function setup(variant = 'drill', reach = .19) {
  const state = createInitialState('battleship', 1, undefined, 'hull.national.jp.bb.' + variant)
  const ship = state.entities.get('ship.player') as ShipEntity
  ship.pos = { x: 1000, y: 1000, z: 0 }
  ship.angle = 0
  ship.speed = ship.targetSpeed = ship.maxSpeed
  const target: ShipEntity = {
    ...ship, id: 'enemy', team: 'enemy', angle: Math.PI / 2, speed: 0, targetSpeed: 0,
    armor: 0, hp: 1000, maxHp: 1000, templateId: 'hull.enemy.destroyer.basic',
  }
  const { length } = shipContactDimensions(ship)
  target.pos = { ...ship.pos, x: ship.pos.x + length * (.5 + reach) + shipContactDimensions(target).beam / 2 }
  state.entities = new Map([[ship.id, ship], [target.id, target]])
  state.mapObstacles = []
  return { state, ship, target }
}

const enemy = (state: CombatState) => state.entities.get('enemy') as ShipEntity

it('cuts before hull collision and never stacks hits on movement substeps', () => {
  const { state, ship } = setup()
  const hit = stepCollisions(state)
  expect(enemy(hit).hp).toBe(760)
  expect(hit.metrics.damageByWeapon.drill).toBe(240)
  expect(hit.metrics.playerAmmoSpent).toBe(0)
  expect((hit.entities.get(ship.id) as ShipEntity).hp).toBe(ship.hp)
  expect(enemy(stepCollisions(hit)).hp).toBe(760)
  expect(enemy(stepCollisions({ ...hit, tick: hit.tick + 14 })).hp).toBe(760)
  expect(enemy(stepCollisions({ ...hit, tick: hit.tick + 15 })).hp).toBe(520)
  expect(enemy(stepMovementAndCollisions(state)).hp).toBe(760)
})

it('uses the longer giant drill, speed, armour and barrier and credits a kill once', () => {
  expect(enemy(stepCollisions(setup('drill', .27).state)).hp).toBe(1000)
  const { state, target, ship } = setup('megadrill', .27)
  ship.speed = ship.maxSpeed / 2
  target.armor = 100
  target.barrier = 50
  target.hp = 90
  const hit = stepCollisions(state)
  expect(enemy(hit).destroyed).toBe(true)
  expect(hit.metrics.damageByWeapon.drill).toBe(90)
  expect(stepCollisions(hit).metrics.enemiesDestroyed).toBe(1)
  expect(hit.eventLog.filter(e => e.type === 'entity.destroyed')).toHaveLength(1)
})

it('requires a forward-moving drill and a hostile surface target in front', () => {
  const { state, ship, target } = setup()
  const miss = () => expect(stepCollisions(state).metrics.damageByWeapon.drill).toBeUndefined()
  ship.speed = 0
  miss()
  ship.speed = -1
  miss()
  ship.speed = ship.maxSpeed
  ship.angle = Math.PI
  miss()
  ship.angle = 0
  target.team = 'player'
  miss()
  target.team = 'enemy'
  target.templateId = 'hull.enemy.submarine'
  state.tick = 270
  state.engagementTick = 0
  state.entryPath = []
  miss()
  target.templateId = 'hull.enemy.destroyer.basic'
  ship.templateId = 'hull.battleship.basic'
  miss()
})

it.each([true, false])('rotates only the drill in the combat model (compact %s)', compact => {
  const { ship } = setup()
  const visual = createShipVisual(ship, 1, undefined, compact)
  const angle = visual.model.rotation.x
  spinDrill(visual.rotor, .5)
  expect(visual.rotor?.rotation.x).toBeCloseTo(1.5 * Math.PI)
  expect(visual.model.rotation.x).toBe(angle)
})

it('sustains a forward push without multiplying hull damage or piercing islands', () => {
  const { state, ship, target } = setup()
  const bow = ship.pos.x + shipContactDimensions(ship).length / 2
  state.mapObstacles = [{ id: 'rock', x: bow + 1, y: ship.pos.y, rx: .5, ry: .5 }]
  expect(enemy(stepCollisions(state)).hp).toBe(target.hp)
  state.mapObstacles = []
  let next = state
  for (let tick = 0; tick < 46; tick++) next = stepMovementAndCollisions({ ...next, tick })
  const hits = next.eventLog.filter(event => event.type === 'weapon.hit' && event.weaponId === 'drill')
  expect(hits.map(event => event.tick)).toEqual([0, 15, 30, 45])
  expect((next.entities.get(ship.id) as ShipEntity).hp).toBeGreaterThanOrEqual(ship.maxHp * .99)
})
