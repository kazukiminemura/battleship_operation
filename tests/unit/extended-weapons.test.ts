import { describe, expect, it } from 'vitest'
import { defaultHLGDesign, HLG_PART_BY_ID, hlgDesignToLoadout, hlgGridSpec, makeComponent } from '../../src/designer/hlg-system'
import { extendedWeapons, specifications } from '../../src/game/data/extended-weapons'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { displayWeaponName } from '../../src/game/data/weapon-names'
import { WEAPON_SHOP } from '../../src/game/data/weapon-shop'
import { weaponRange } from '../../src/game/data/weapon-range'
import { WORLD_DIAGONAL } from '../../src/game/data/sea-scale'
import { GUN_PROFILES } from '../../src/game/simulation/gun-profiles'
import { stepProjectiles } from '../../src/game/simulation/projectiles'
import { createRngStreams } from '../../src/game/simulation/random'
import { TICKS_PER_SECOND } from '../../src/game/simulation/ticker'
import { getWeaponConfig } from '../../src/game/simulation/weapon-strategies'
import { fireWeaponAtSlot } from '../../src/game/simulation/weapons'
import type { ShipEntity } from '../../src/game/simulation/types'

describe('expanded designer arsenal', () => {
  it.each([
    ['100mm.l65', 1000, 4],
    ['127mm.l50', 915, 7.5],
    ['203mm.l50', 840, 15],
    ['460mm.l45', 780, 40],
  ] as const)('uses unscaled muzzle velocity and reload for %s', (gun, velocity, seconds) => {
    const config = getWeaponConfig('weapon.gun.' + gun, 'gun')
    expect(config.speed * TICKS_PER_SECOND).toBeCloseTo(velocity)
    expect(config.cooldown).toBe(seconds * TICKS_PER_SECOND)
  })

  it.each([
    ['weapon.gun.100mm.l65', 19500],
    ['weapon.gun.127mm.l50', 18380],
    ['weapon.gun.155mm.l60', 27400],
    ['weapon.gun.203mm.l50', 29400],
    ['weapon.gun.406mm.l50', 38720],
    ['weapon.gun.406mm.he.forward', 36741],
    ['weapon.gun.460mm.l45', 42030],
    ['weapon.gun.460mm', 42030],
    ['weapon.boss.460mm.twin.aft', 42030],
  ] as const)('uses surface range in metres and enough flight ticks for %s', (id, metres) => {
    const config = getWeaponConfig(id, 'gun')
    expect(config.maxRange).toBe(metres)
    expect(config.lifetime).toBe(Math.ceil(metres / config.speed))
  })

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
        expect(muzzleMps).toBeGreaterThanOrEqual(700)
        expect(muzzleMps).toBeLessThanOrEqual(1050)
        expect(speed * TICKS_PER_SECOND).toBeCloseTo(muzzleMps!)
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

  it('covers every shop and ship weapon without relying on generic class defaults', () => {
    const shipWeapons = Object.values(STATIC_DATA.ships).flatMap(ship => ship.weapons)
    for (const { id, type } of [...WEAPON_SHOP, ...shipWeapons]) {
      const config = getWeaponConfig(id, type)
      const reference = weaponRange(id)
      if (reference === undefined) expect(GUN_PROFILES[id], id).toBeDefined()
      else expect(config.maxRange, id).toBe(reference)
      expect(config.maxRange, id).toBeGreaterThan(0)
      expect(config.maxRange, id).toBeLessThanOrEqual(WORLD_DIAGONAL)
      expect(config.lifetime, id).toBe(Math.ceil(config.maxRange / config.speed))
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
      const component = makeComponent(part, { c: grid.centerC, r: grid.topR + 48 }, 0, 0)
      const loadout = hlgDesignToLoadout(hull, { ...design, components: [component] })
      const state = createInitialState('battleship', 1, loadout)
      const player = state.entities.get('ship.player') as ShipEntity
      const fired = fireWeaponAtSlot(state, player.id, 0, { ...player.pos, y: player.pos.y - Math.min(480, w.config.maxRange * .8) }, createRngStreams(42).combat)
      expect(fired.eventLog[0], w.name).toMatchObject({ type: 'weapon.fired', weaponId: w.id, salvoCount: w.barrels })
      expect((fired.entities.get(player.id) as ShipEntity).weapons[0]!.ammo).toBe(w.ammo * 3 - w.barrels)
      if (w.profile || w.type === 'missile' || w.id.startsWith('weapon.aa.sam.')) {
        const shell = [...fired.entities.values()].find(entity => entity.kind === 'projectile' && entity.weaponId === w.id)
        if (shell?.kind !== 'projectile') throw new Error('Missing shell for ' + w.id)
        expect(Math.hypot(shell.vel.x, shell.vel.y)).toBeCloseTo(w.config.speed)
        expect(shell.lifetime).toBeGreaterThan(0)
        expect(shell.lifetime).toBeLessThanOrEqual(w.config.lifetime)
      }
    }
  })
})

it('keeps machine gun speed independent of barrel count', () => {
  for (const [mm, mps] of [[20, 925], [25, 900], [30, 875]] as const) {
    for (const barrels of [2, 3, 4]) {
      const config = getWeaponConfig(`weapon.aa.machinegun.${mm}mm.${barrels}`, 'aa')
      expect(config.speed * TICKS_PER_SECOND).toBeCloseTo(mps)
      expect(config.lifetime).toBe(Math.ceil(config.maxRange / config.speed))
    }
  }
})

it('uses reference ranges with matching projectile lifetimes', () => {
  for (const [id, type, speed, range] of [
    ['weapon.gun.100mm.l30', 'gun', 720 / TICKS_PER_SECOND, 13913],
    ['weapon.gun.127mm.ap', 'gun', 843 / TICKS_PER_SECOND, 14553],
    ['weapon.secondary.127mm.dual', 'secondary', 885 / TICKS_PER_SECOND, 14800],
    ['weapon.secondary.152mm.twin.port', 'secondary', 920 / TICKS_PER_SECOND, 25740],
    ['weapon.gun.railgun', 'gun', 280, 92600],
    ['weapon.gun.laser', 'gun', 4000, 4000],
    ['weapon.gun.coastal', 'gun', 20, 19660],
    ['weapon.torpedo.533mm.basic', 'torpedo', 8, 7000],
    ['weapon.aa.20mm.dd', 'aa', 925 / TICKS_PER_SECOND, 910],
    ['weapon.aa.yamato.25mm', 'aa', 900 / TICKS_PER_SECOND, 1500],
    ['weapon.secondary.pulse.30mm', 'secondary', 875 / TICKS_PER_SECOND, 4000],
    ['weapon.missile.antiship.dd', 'missile', 11, 40000],
    ['weapon.missile.cruise.cl', 'missile', 10, 135765],
    ['weapon.missile.hayate', 'missile', 26, 40000],
    ['weapon.missile.vls.ship.ii', 'missile', 35, 135765],
    ['weapon.missile.ssm.twin', 'missile', 26, 40000],
    ['weapon.aa.sam.vls', 'aa', 55, 15000],
    ['weapon.missile.asw.vls', 'missile', 32, 22000],
    ['weapon.missile.asw.rocket', 'missile', 32, 2800],
    ['weapon.missile.rocket.20cm', 'missile', 12, 2500],
    ['weapon.missile.rocket.28cm', 'missile', 30, 3500],
  ] as const) {
    const cfg = getWeaponConfig(id, type)
    if (id.endsWith('laser') || id.endsWith('coastal')) expect(cfg.muzzleMps).toBeUndefined()
    expect(cfg, id).toMatchObject({ speed, maxRange: range })
    expect(cfg.lifetime).toBe(Math.ceil(range / speed))
  }
})

it('stops a missile at 40 km even when its final step is shorter than one tick', () => {
  const state = createInitialState()
  const player = state.entities.get('ship.player') as ShipEntity
  state.entities.clear()
  state.entities.set(player.id, player)
  const launchPos = { x: 10000, y: 10000, z: 0 }
  const weaponId = 'weapon.missile.antiship.dd'
  const { speed, lifetime } = getWeaponConfig(weaponId, 'missile')
  state.entities.set('round', {
    id: 'round', kind: 'projectile', ownerId: player.id, weaponId, weaponType: 'missile',
    launchPos, pos: { ...launchPos, x: launchPos.x + (lifetime - 1) * speed },
    vel: { x: speed, y: 0, z: 0 }, damage: 1, lifetime: 1, initialLifetime: lifetime,
    maxHeight: 0, destroyed: false,
  })
  const rng = createRngStreams(42).combat
  const end = stepProjectiles(state, rng)
  expect(end.entities.get('round')).toMatchObject({ pos: { x: 50000 }, destroyed: true })
  expect(stepProjectiles(end, rng).entities.has('round')).toBe(false)
})
