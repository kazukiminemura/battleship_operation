import { describe, expect, it } from 'vitest'
import { defaultHLGDesign, HLG_PART_BY_ID, hlgDesignToLoadout, hlgGridSpec, makeComponent } from '../../src/designer/hlg-system'
import { extendedWeapons } from '../../src/game/data/extended-weapons'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { createInitialState } from '../../src/game/data/masterdata'
import { displayWeaponName } from '../../src/game/data/weapon-names'
import { WEAPON_SHOP } from '../../src/game/data/weapon-shop'
import { createRngStreams } from '../../src/game/simulation/random'
import { getWeaponConfig } from '../../src/game/simulation/weapon-strategies'
import { fireWeaponAtSlot } from '../../src/game/simulation/weapons'
import type { ShipEntity } from '../../src/game/simulation/types'

describe('expanded designer arsenal', () => {
  it('has unique selectable entries, valid ranges and readable results', () => {
    expect(new Set(WEAPON_SHOP.map(w => w.id)).size).toBe(WEAPON_SHOP.length)
    expect(new Set(WEAPON_SHOP.map(w => w.name)).size).toBe(WEAPON_SHOP.length)
    for (const w of extendedWeapons) {
      expect(displayWeaponName(w.id)).toBe(w.name)
      const config = getWeaponConfig(w.id, w.type)
      expect(config).toEqual(w.config)
      expect(config.lifetime * config.speed).toBeGreaterThanOrEqual(config.maxRange)
      expect(config.cooldown).toBeGreaterThan(0)
    }
  })

  it('transfers every extra mount from a designer slot into a live salvo', () => {
    const hull = HULL_CATALOG.find(h => h.templateId === 'hull.battleship.basic')!
    const design = defaultHLGDesign(hull)
    const grid = hlgGridSpec(hull)
    for (const w of extendedWeapons) {
      const part = HLG_PART_BY_ID['part.weapon.' + w.id]!
      expect(part.weaponFamily).toBe(w.family)
      expect(part.allowedShipClasses).toContain('battleship')
      const component = makeComponent(part, { c: grid.centerC, r: 50 }, 0, 0)
      const loadout = hlgDesignToLoadout(hull, { ...design, components: [component] })
      const state = createInitialState('battleship', 1, loadout)
      const player = state.entities.get('ship.player') as ShipEntity
      const fired = fireWeaponAtSlot(state, player.id, 0, { ...player.pos, y: player.pos.y - 480 }, createRngStreams(42).combat)
      expect(fired.eventLog[0], w.name).toMatchObject({ type: 'weapon.fired', weaponId: w.id, salvoCount: w.barrels })
      expect((fired.entities.get(player.id) as ShipEntity).weapons[0]!.ammo).toBe(w.ammo * 3 - w.barrels)
    }
  })
})
