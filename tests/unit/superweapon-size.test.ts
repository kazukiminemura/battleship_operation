import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { createShipVisual, rescaleShipVisual, shipDesignKey } from '../../src/game/rendering/combat-ship-visual'
import { stepProjectiles } from '../../src/game/simulation/projectiles'
import { SeededRandom } from '../../src/game/simulation/random'
import { FLAGSHIP_ID } from '../../src/game/simulation/mission'
import { shipContactDimensions } from '../../src/game/simulation/ship-contact'
import { hullTouchesLand } from '../../src/game/simulation/shore-contact'
import { hullEntry } from '../../src/game/simulation/laser-contact'
import { stepSuperweapon } from '../../src/game/simulation/superweapon'
import type { Entity, ShipEntity } from '../../src/game/simulation/types'

it.each([[10, 1.5], [20, 1.75], [30, 2], [40, 2], [50, 2.5], [60, 3]])(
  'scales the stage %i flagship and its contact envelope together', (stage, ratio) => {
    const state = createInitialState('destroyer', stage)
    const ship = state.entities.get(FLAGSHIP_ID) as ShipEntity
    const base = { ...ship, superweaponScale: undefined }
    expect(ship.superweaponScale).toBe(ratio)
    expect(shipDesignKey(ship)).not.toEqual(shipDesignKey(base))
    const visual = createShipVisual(ship, 1)
    const normal = createShipVisual(base, 1)
    expect(visual.model.scale.x).toBeCloseTo(normal.model.scale.x * ratio)
    expect(visual.shadow.scale.y).toBeCloseTo(normal.shadow.scale.y * ratio)
    rescaleShipVisual(visual, .5)
    expect(visual.model.scale.x).toBeCloseTo(normal.model.scale.x * ratio / 2)
    const { length, beam } = shipContactDimensions(ship)
    expect(length).toBeCloseTo(shipContactDimensions(base).length * ratio)
    expect(beam).toBeCloseTo(shipContactDimensions(base).beam * ratio)
    expect(hullTouchesLand(ship, ship.pos.x, ship.pos.y, state.mapObstacles)).toBe(false)
    const bow = { x: ship.pos.x + Math.cos(ship.angle) * length * .45,
      y: ship.pos.y + Math.sin(ship.angle) * length * .45, z: 0 }
    expect(hullEntry(ship, bow, bow)).toBe(0)
    expect(hullEntry(base, bow, bow)).toBe(Infinity)
    ship.hp = ship.maxHp * .25
    expect((stepSuperweapon(state).entities.get(FLAGSHIP_ID) as ShipEntity).superweaponScale).toBe(ratio)
    expect((state.entities.get('ship.player') as ShipEntity).superweaponScale).toBeUndefined()
  })

it('hits the expanded bow with a passing torpedo but misses beyond the bow', () => {
  const state = createInitialState('destroyer', 60)
  const boss = state.entities.get(FLAGSHIP_ID) as ShipEntity
  const { length, beam } = shipContactDimensions(boss)
  function remainingHp(along: number) {
    const { x, y } = boss.pos
    const entities = new Map<string, Entity>()
    entities.set(boss.id, { ...boss, angle: 0 })
    entities.set('torpedo', {
      kind: 'projectile', id: 'torpedo', ownerId: 'ship.player', ownerTeam: 'player',
      weaponType: 'torpedo', weaponId: 'weapon.torpedo.533mm.basic',
      pos: { x: x + length * along, y: y - beam / 2 - 2, z: 0 }, vel: { x: 0, y: 6, z: 0 },
      damage: 500, lifetime: 100, initialLifetime: 100, maxHeight: 0, destroyed: false,
    })
    const next = stepProjectiles({ ...state, entities, mapObstacles: [] }, new SeededRandom(1))
    return (next.entities.get(boss.id) as ShipEntity).hp
  }
  expect(remainingHp(.45)).toBeLessThan(boss.hp)
  expect(remainingHp(.55)).toBe(boss.hp)
})
