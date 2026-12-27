import { expect, it } from 'vitest'
import { calculateHLGStats, defaultHLGDesign, findNearestValidCell, HLG_PART_BY_ID, hlgDesignToLoadout, makeComponent } from '../../src/designer/hlg-system'
import { quickOutfit } from '../../src/designer/quick-outfit'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { createInitialState, makeShipFromTemplate } from '../../src/game/data/masterdata'
import { isAnchoredMine, type MineKind } from '../../src/game/simulation/mines'
import { stepProjectiles } from '../../src/game/simulation/projectiles'
import { SeededRandom } from '../../src/game/simulation/random'
import { TICKS_PER_SECOND as second } from '../../src/game/simulation/ticker'
import type { CombatState, ProjectileEntity, ShipEntity } from '../../src/game/simulation/types'
import { fireWeaponAtSlot } from '../../src/game/simulation/weapons'

function mines(state: CombatState) {
  return [...state.entities.values()].filter((e): e is ProjectileEntity => e.kind === 'projectile' && !e.destroyed)
}

function launch(kind: MineKind) {
  const hull = HULL_CATALOG.find(h => h.minStage === 1 && h.shipType === 'destroyer')!
  const design = defaultHLGDesign(hull)
  const result = quickOutfit(hull, design, 'mine')
  if ('reason' in result) throw new Error(result.reason)
  const id = 'weapon.torpedo.mine.' + kind
  const part = HLG_PART_BY_ID['part.weapon.' + id]!
  const { cell, rotation, weaponSlot } = result.added
  // A minefield launcher needs more space than the starter contact mine.
  const position = findNearestValidCell(hull, design, part, cell, rotation, weaponSlot)
  if (!position) throw new Error(id)
  design.components.push(makeComponent(part, position, rotation, weaponSlot))
  expect(calculateHLGStats(hull, design).canDeploy).toBe(true)
  const state = createInitialState(hull.shipType, 1, hlgDesignToLoadout(hull, design))
  state.mapObstacles = []
  const player = state.entities.get('ship.player') as ShipEntity
  player.angle = 0
  state.entities = new Map([[player.id, player]])
  const slot = player.weapons.findIndex(w => w.id === id)
  const target = { x: player.pos.x + 537.25, y: player.pos.y, z: 0 }
  const fired = fireWeaponAtSlot(state, player.id, slot, target, new SeededRandom(55))
  const count = kind === 'field' ? 3 : 1
  expect(mines(fired)).toHaveLength(count)
  expect((fired.entities.get(player.id) as ShipEntity).weapons[slot]!.ammo).toBe(player.weapons[slot]!.ammo - count)
  const enemy = makeShipFromTemplate({ id: 'ship.enemy', templateId: 'hull.enemy.frigate', team: 'enemy',
    x: target.x, y: target.y, angle: 0 })
  return { fired, target, enemy, travel: mines(fired)[0]!.lifetime }
}

function advance(state: CombatState, ticks: number) {
  const rng = new SeededRandom(55)
  for (let i = 0; i < ticks; i++) state = stepProjectiles({ ...state, tick: state.tick + 1 }, rng)
  return state
}

it('lays a contact mine at the exact aim point beyond a passing ship and waits for contact', () => {
  const { fired, target, travel, enemy } = launch('contact')
  fired.entities.set(enemy.id, { ...enemy, pos: { ...target, x: target.x - 150 } })
  const armed = advance(fired, travel)
  expect(mines(armed)[0]).toMatchObject({ pos: target, lifetime: 20 * second })
  expect(armed.entities.get(enemy.id)).toMatchObject({ hp: enemy.hp })
  armed.entities.set(enemy.id, enemy)
  expect(advance(armed, 1).eventLog.at(-1)?.targetId).toBe(enemy.id)
})

it('lays three different moorings and expires without a blast after 20 seconds', () => {
  const { fired, target, travel } = launch('field')
  const armed = advance(fired, travel)
  const field = mines(armed)
  expect(field.every(isAnchoredMine)).toBe(true)
  expect(field[0]!.pos.y).toBeLessThan(target.y)
  expect(field[1]!.pos).toEqual(target)
  expect(field[2]!.pos.y).toBeGreaterThan(target.y)
  for (const shot of field) expect(shot.pos).toEqual(shot.targetPos)
  const expired = advance(armed, 20 * second)
  expect(mines(expired)).toHaveLength(0)
  expect(expired.eventLog.some(event => event.blastRadius)).toBe(false)
})

it.each([75, 76])('checks the proximity fuse immediately at deployment (%i m)', distance => {
  const { fired, target, travel, enemy } = launch('guided')
  fired.entities.set(enemy.id, { ...enemy, pos: { ...target, y: target.y + distance } })
  const armed = advance(fired, travel)
  expect(armed.eventLog.some(event => event.type === 'weapon.hit')).toBe(distance === 75)
})

it('delays detonation even when a ship is already on top of the timer', () => {
  const { fired, travel, enemy } = launch('timer')
  fired.entities.set(enemy.id, enemy)
  const waiting = advance(fired, travel + 4 * second - 1)
  expect(waiting.entities.get(enemy.id)).toMatchObject({ hp: enemy.hp })
  expect(mines(waiting)[0]!.lifetime).toBe(1)
  const result = advance(waiting, 1)
  expect(mines(result)).toHaveLength(0)
  expect(result.eventLog.filter(e => e.type === 'weapon.hit')).toHaveLength(1)
})

it('stops the carrier on land without arming its timer', () => {
  const { fired, travel, target } = launch('timer')
  fired.mapObstacles = [{ id: 'island', x: target.x - 150, y: target.y, rx: 20, ry: 50 }]
  const stopped = advance(fired, travel)
  expect(mines(stopped)).toHaveLength(0)
  expect(stopped.eventLog.at(-1)?.blastRadius).toBeUndefined()
})
