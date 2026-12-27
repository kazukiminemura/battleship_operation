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

  it('uses arcade gun reloads while preserving AA timing', () => {
    expect(getWeaponConfig('weapon.gun.406mm.twin', 'gun').cooldown).toBe(Math.round(3.6 * TICKS_PER_SECOND))
    expect(getWeaponConfig('weapon.gun.460mm', 'gun').cooldown).toBe(Math.round(4.5 * TICKS_PER_SECOND))
    expect(getWeaponConfig('weapon.aa.ciws.bb', 'aa').cooldown).toBeLessThan(TICKS_PER_SECOND)
  })

  it.each([
    ['missile.antiship.dd', 8], ['missile.cruiser.standard', 10], ['missile.antiship.bb', 12],
    ['missile.battleship.longrange', 15], ['missile.cruise.cl', 18], ['missile.dimension', 18],
    ['missile.vls.multiwarhead', 15], ['missile.vls.special', 20], ['missile.large', 20],
    ['missile.sam.dd', 5], ['aa.sam.cl', 5], ['missile.rocket.20cm', 12],
    // Developed launchers retain their own timing.
    ['missile.vls.ship', 12], ['missile.vls.ship.ii', 13], ['missile.ssm.twin', 7],
    ['missile.ssm.quad', 9], ['aa.sam.vls', 2], ['aa.sam.vls.ii', 2], ['missile.rocket.12cm', 6.2],
  ] as const)('matches the %s reload in design and combat', (model, seconds) => {
    const id = 'weapon.' + model
    const type = model.startsWith('aa.') ? 'aa' : 'missile'
    expect(HLG_PART_BY_ID['part.weapon.' + id]).toMatchObject({ type, reload: seconds })
    expect(getWeaponConfig(id, type).cooldown).toBe(Math.round(seconds * TICKS_PER_SECOND))
  })

  it.each([
    ['533mm.basic', 15], ['610mm.dd', 18], ['610mm.cl', 18], ['610mm.bb', 20],
    ['533mm.oxygen', 400 / TICKS_PER_SECOND], ['533mm.guided', 400 / TICKS_PER_SECOND],
    ['610mm.oxygen', 458 / TICKS_PER_SECOND], ['610mm.guided', 458 / TICKS_PER_SECOND],
  ] as const)('matches the %s torpedo reload in design and combat', (model, seconds) => {
    const id = 'weapon.torpedo.' + model
    expect(getWeaponConfig(id, 'torpedo').cooldown / TICKS_PER_SECOND).toBe(seconds)
    expect(HLG_PART_BY_ID['part.weapon.' + id]?.reload).toBe(seconds)
  })
})
