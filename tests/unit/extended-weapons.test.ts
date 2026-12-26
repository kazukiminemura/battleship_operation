import { describe, expect, it } from 'vitest'
import { defaultHLGDesign, HLG_PART_BY_ID, hlgDesignToLoadout, hlgGridSpec, makeComponent } from '../../src/designer/hlg-system'
import { extendedWeapons, specifications } from '../../src/game/data/extended-weapons'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { createInitialState } from '../../src/game/data/masterdata'
import { displayWeaponName } from '../../src/game/data/weapon-names'
import { WEAPON_SHOP } from '../../src/game/data/weapon-shop'
import { GUN_PROFILES } from '../../src/game/simulation/gun-profiles'
import { createRngStreams } from '../../src/game/simulation/random'
import { getWeaponConfig } from '../../src/game/simulation/weapon-strategies'
import { fireWeaponAtSlot } from '../../src/game/simulation/weapons'
import type { ShipEntity } from '../../src/game/simulation/types'

describe('expanded designer arsenal', () => {
  it('covers 21 calibers from L/30 to L/65, with L/70 through 254 mm and three legacy IDs', () => {
    const legacy = new Map([
      ['508mm.l65', '508mm.long'], ['610mm.l60', '610mm.long'], ['800mm.l60', '800mm.super'],
    ])
    const calibers = [100, 127, 140, 152, 155, 203, 254, 280, 305, 356, 381, 406, 410, 432, 457, 460, 508, 560, 610, 800, 1000]
    expect(extendedWeapons.filter(w => w.profile)).toHaveLength(172)
    for (const mm of calibers) {
      let previousSpeed = 0
      let previousWeight = 0
      let previousRange = 0
      for (const length of [30, 35, 40, 45, 50, 55, 60, 65, 70]) {
        const key = mm + 'mm.l' + length
        const gun = specifications.get('weapon.gun.' + key)
        if (length === 70 && mm > 254) {
          expect(gun).toBeUndefined()
          continue
        }
        const id = 'weapon.gun.' + (legacy.get(key) ?? key)
        expect(GUN_PROFILES[id]).toEqual({ caliber: mm, barrelLength: length, shellType: 'AP' })
        const { speed, maxRange, muzzleMps } = getWeaponConfig(id, 'gun')
        expect(speed).toBeGreaterThan(previousSpeed)
        expect(maxRange).toBeGreaterThan(previousRange)
        expect(muzzleMps).toBe(350 + 10 * length)
        expect(speed * 30).toBeCloseTo(muzzleMps! * 2)
        previousSpeed = speed
        previousRange = maxRange
        if (legacy.has(key)) {
          expect(gun).toBeUndefined()
          expect(HLG_PART_BY_ID['part.weapon.' + id]).toBeDefined()
          continue
        }
        expect(gun?.weight).toBeGreaterThan(previousWeight)
        expect(HLG_PART_BY_ID['part.weapon.' + id]?.weight).toBe(gun!.weight)
        previousWeight = gun!.weight
      }
    }
  })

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
      if (w.profile) {
        const shell = [...fired.entities.values()].find(entity => entity.kind === 'projectile' && entity.weaponId === w.id)
        if (shell?.kind !== 'projectile') throw new Error('Missing shell for ' + w.id)
        expect(Math.hypot(shell.vel.x, shell.vel.y)).toBeCloseTo(w.config.speed)
        expect(shell.lifetime).toBeGreaterThan(0)
        expect(shell.lifetime).toBeLessThanOrEqual(w.config.lifetime)
      }
    }
  })
})

it('scales only travelling main and secondary rounds and preserves their ranges', () => {
  for (const [id, type, speed, range] of [
    ['weapon.gun.100mm.l30', 'gun', 1300 / 30, 1160],
    ['weapon.gun.127mm.ap', 'gun', 1460 / 30, 1380],
    ['weapon.secondary.127mm.dual', 'secondary', 1600 / 30, 1580],
    ['weapon.secondary.152mm.twin.port', 'secondary', 60, 1300],
    ['weapon.gun.railgun', 'gun', 560, 4400],
    ['weapon.gun.laser', 'gun', 3400, 3400],
    ['weapon.gun.coastal', 'gun', 20, 1200],
    ['weapon.torpedo.533mm.basic', 'torpedo', 8, 1200],
    ['weapon.aa.20mm.dd', 'aa', 30, 650],
    ['weapon.missile.antiship.dd', 'missile', 11, 1760],
  ] as const) {
    const cfg = getWeaponConfig(id, type)
    if (id.endsWith('laser') || id.endsWith('coastal')) expect(cfg.muzzleMps).toBeUndefined()
    expect(cfg, id).toMatchObject({ speed, maxRange: range })
    if (type === 'gun' || type === 'secondary') expect(cfg.lifetime).toBe(Math.ceil(range / speed))
  }
})
