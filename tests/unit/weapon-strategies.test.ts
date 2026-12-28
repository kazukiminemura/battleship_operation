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
    ['gun.203mm.l50', 15], ['gun.254mm.l50', 18], ['gun.356mm.l45', 18],
    ['gun.381mm.l45', 20], ['gun.406mm.twin', 20], ['gun.410mm.l45', 20],
    ['gun.432mm.l45', 22], ['gun.460mm', 22], ['gun.508mm.long', 24],
    ['gun.560mm.l50', 25], ['gun.610mm.long', 27], ['gun.800mm.super', 31],
    ['gun.1000mm.l50', 36],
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
