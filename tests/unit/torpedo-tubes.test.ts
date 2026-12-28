import { describe, expect, it } from 'vitest'
import { defaultHLGDesign, hlgDesignToLoadout, normalizeHLGDesign } from '../../src/designer/hlg-system'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { createInitialState } from '../../src/game/data/masterdata'
import { SeededRandom } from '../../src/game/simulation/random'
import type { ShipEntity } from '../../src/game/simulation/types'
import { fireWeaponAtSlot } from '../../src/game/simulation/weapons'

// The legacy starter layout mounts one 533 mm rack on each broadside.
const hull = HULL_CATALOG.find(h => h.templateId === 'hull.cl.heavy')!

describe('torpedo tube selection', () => {
  it.each([[1, 9], [2, 9], [3, 9], [4, 9], [5, 9], [5, 2]])(
    'launches from a %i-tube mount with %i rounds remaining', (barrels, ammo) => {
      const design = defaultHLGDesign(hull, 'starter')
      const racks = design.components.filter(c => c.partId === 'part.weapon.weapon.torpedo.533mm.basic')
      for (const rack of racks) rack.barrels = barrels
      const restored = normalizeHLGDesign(hull, design)
      const group = hlgDesignToLoadout(hull, restored).find(w => w.id === 'weapon.torpedo.533mm.basic')!
      expect(group.mounts!.map(m => m.barrels)).toEqual([barrels, barrels])

      // The two racks face opposite sides. Only the one bearing on the target can fire.
      const state = createInitialState(hull.shipType, 1, [{ ...group, ammo }], hull.templateId)
      const ship = state.entities.get('ship.player') as ShipEntity
      const angle = ship.angle + group.mounts![0]!.firingArc!.center
      const target = { x: ship.pos.x + Math.cos(angle) * 450, y: ship.pos.y + Math.sin(angle) * 450, z: 0 }
      const fired = fireWeaponAtSlot(state, ship.id, 0, target, new SeededRandom(1))
      const count = Math.min(barrels, ammo)
      expect([...fired.entities.values()].filter(e => e.kind === 'projectile')).toHaveLength(count)
      expect(fired.eventLog.find(e => e.type === 'weapon.fired')?.salvoCount).toBe(count)
      expect((fired.entities.get(ship.id) as ShipEntity).weapons[0]!.ammo).toBe(ammo - count)
    })
})
