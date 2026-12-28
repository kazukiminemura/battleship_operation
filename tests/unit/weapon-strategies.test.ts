import { specialWeaponStats } from '../../src/game/data/special-weapon-stats'
import { weaponFamilies, weaponModels } from '../../src/game/data/weapon-branches'
import { describe, expect, it } from 'vitest'
import { HLG_PART_BY_ID } from '../../src/designer/hlg-parts'
import { getWeaponConfig, getWeaponStrategy, WEAPON_CONFIGS } from '../../src/game/simulation/weapon-strategies'
import { TICKS_PER_SECOND } from '../../src/game/simulation/ticker'
import type { BuildingEntity } from '../../src/game/simulation/types'

function building(team: BuildingEntity['team'] = 'enemy'): BuildingEntity {
  return {
    kind: 'building',
    id: 'building.test',
    pos: { x: 0, y: 0, z: 0 },
    hp: 100,
    maxHp: 100,
    radius: 40,
    team,
    destroyed: false,
    templateId: 'building.test',
  }
}

describe('weapon strategies', () => {
  it('exposes range config for every weapon type', () => {
    expect(WEAPON_CONFIGS.gun.maxRange).toBeGreaterThan(0)
    expect(WEAPON_CONFIGS.aa.maxRange).toBeGreaterThan(0)
    expect(WEAPON_CONFIGS.missile.maxRange).toBeGreaterThan(0)
    expect(WEAPON_CONFIGS.torpedo.maxRange).toBeGreaterThan(0)
  })

  it('keeps torpedoes from targeting buildings', () => {
    expect(getWeaponStrategy('torpedo').canTargetBuilding(building())).toBe(false)
    expect(getWeaponStrategy('gun').canTargetBuilding(building())).toBe(true)
  })

  it('uses the larger of hit radius and building radius', () => {
    expect(getWeaponStrategy('aa').buildingHitRadius(building())).toBe(40)
    expect(getWeaponStrategy('missile').buildingHitRadius({ ...building(), radius: 5 })).toBe(25)
  })

  it('supports long-range battleship weapon overrides', () => {
    expect(getWeaponConfig('weapon.gun.406mm.twin.forward', 'gun').maxRange)
      .toBeGreaterThan(WEAPON_CONFIGS.gun.maxRange)
    expect(getWeaponConfig('weapon.missile.battleship.longrange', 'missile').maxRange)
      .toBeGreaterThan(WEAPON_CONFIGS.missile.maxRange)
  })

  it('preserves AA timing', () => {
    expect(getWeaponConfig('weapon.aa.ciws.bb', 'aa').cooldown).toBeLessThan(TICKS_PER_SECOND)
  })

  it.each([
    ['gun.100mm.l65', 4], ['gun.127mm.l50', 5], ['gun.152mm.l50', 5.5],
    ['gun.203mm.l50', 6], ['gun.254mm.l50', 7], ['gun.305mm.l45', 8], ['gun.356mm.l45', 9],
    ['gun.381mm.l45', 10], ['gun.406mm.twin', 10], ['gun.410mm.l45', 10],
    ['gun.432mm.l45', 11], ['gun.460mm', 11], ['gun.508mm.long', 12],
    ['gun.560mm.l50', 13], ['gun.610mm.long', 14], ['gun.800mm.super', 16],
    ['gun.1000mm.l50', 20],
    ['secondary.127mm.twin', 3], ['secondary.127mm.dual', 5],
    ['missile.antiship.dd', 8], ['missile.cruiser.standard', 10], ['missile.antiship.bb', 12],
    ['missile.battleship.longrange', 15], ['missile.cruise.cl', 18], ['missile.dimension', 18],
    ['missile.vls.multiwarhead', 15], ['missile.vls.special', 20], ['missile.large', 20],
    ['missile.sam.dd', 5], ['aa.sam.cl', 5], ['missile.rocket.20cm', 12],
    // Developed launchers retain their own timing.
    ['missile.vls.ship', 12], ['missile.vls.ship.ii', 13], ['missile.ssm.twin', 7],
    ['missile.ssm.quad', 9], ['aa.sam.vls', 2], ['aa.sam.vls.ii', 2], ['missile.rocket.12cm', 6.2],
    ['torpedo.533mm.basic', 15], ['torpedo.610mm.dd', 18], ['torpedo.610mm.cl', 18], ['torpedo.610mm.bb', 20],
    ['torpedo.533mm.oxygen', 400 / TICKS_PER_SECOND], ['torpedo.533mm.guided', 400 / TICKS_PER_SECOND],
    ['torpedo.610mm.oxygen', 458 / TICKS_PER_SECOND], ['torpedo.610mm.guided', 458 / TICKS_PER_SECOND],
  ] as const)('matches the %s reload in design and combat', (model, seconds) => {
    const id = 'weapon.' + model
    const part = HLG_PART_BY_ID['part.weapon.' + id]
    if (!part?.type) throw new Error('Missing weapon part: ' + id)
    expect(part.type).toBe(model.split('.')[0])
    expect(part.reload).toBe(seconds)
    expect(getWeaponConfig(id, part.type).cooldown / TICKS_PER_SECOND).toBe(seconds)
  })
})

it('increases special weapon damage through every research branch and matches the fitted weapon', () => {
  const groups = weaponFamilies.special.groups
  const parts = groups.flatMap(group => group.columns.flatMap(column => column.ids))
  const weaponId = (part: string) => part.slice('part.weapon.'.length)
  expect(parts).toHaveLength(39)
  expect(new Set(parts.map(weaponId))).toEqual(new Set(specialWeaponStats.keys()))
  for (const id of parts) {
    const part = HLG_PART_BY_ID[id]!
    const weapon = weaponId(id)
    const { power, reload } = specialWeaponStats.get(weapon)!
    const config = getWeaponConfig(weapon, part.type!)
    expect((config.damageMin + config.damageMax) / 2, id).toBe(power)
    expect(config.cooldown / TICKS_PER_SECOND, id).toBe(reload)
    expect(part.reload, id).toBe(reload)
    expect(part.type === 'aa' ? part.antiAir : part.firepower, id).toBe(power * part.barrels!)
    const parent = weaponModels.get(id)!.requires
    const previous = parent && specialWeaponStats.get(weaponId(parent))
    if (previous) expect(power, id).toBeGreaterThan(previous.power)
  }
})

it('trades longer reloads for heavier electromagnetic and superweapon hits', () => {
  const ids = weaponFamilies.special.groups.find(group => group.name === '電磁砲・超兵器')!.columns.flatMap(column => column.ids)
  const seconds = ids.map(id => HLG_PART_BY_ID[id]!.reload)
  expect(seconds).toEqual([2.2, 3.4, 4.8, 6.4, 10, 14, 18, 30])
})
