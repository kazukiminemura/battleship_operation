import { expect, it } from 'vitest'
import { HLG_PART_BY_ID } from '../../src/designer/hlg-system'
import { gunSpreadMeters, researchDetails } from '../../src/designer/research-stats'

it('compares the nominal width of the same mount at 1 km before ship bonuses', () => {
  const short = HLG_PART_BY_ID['part.weapon.weapon.gun.127mm.l35']!
  const long = HLG_PART_BY_ID['part.weapon.weapon.gun.127mm.l45']!
  const single = gunSpreadMeters(short, 1)!
  const triple = gunSpreadMeters(short, 3)!
  expect(triple).toBeGreaterThan(single + 10.4)
  expect(gunSpreadMeters(long, 3)).toBeLessThan(triple)
  expect(researchDetails(short, 3)).toContain(`散布界（1km） ${triple}m`)
})

it('uses the standard secondary mount and omits dispersion for torpedoes', () => {
  const twin = HLG_PART_BY_ID['part.weapon.weapon.secondary.127mm.twin']!
  expect(gunSpreadMeters(twin)).toBeGreaterThan(0)
  expect(gunSpreadMeters(twin)).toBe(gunSpreadMeters(twin, 2))
  const torpedo = HLG_PART_BY_ID['part.weapon.weapon.torpedo.610mm.dd']!
  expect(researchDetails(torpedo)).not.toContain('散布界')
})
