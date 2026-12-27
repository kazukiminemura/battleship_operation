import { expect, it, vi } from 'vitest'
import { drawImpactCrown, impactLayer } from '../../src/game/rendering/impact-art'

it('separates kinetic, underwater, optical, electromagnetic and fuel hits', () => {
  const styles = ['weapon.gun.460mm', 'weapon.torpedo.533mm.basic', 'weapon.gun.laser',
    'weapon.gun.railgun', 'weapon.missile.antiship.bb'].map(impactLayer)
  expect(new Set(styles).size).toBe(5)
  expect(impactLayer('weapon.torpedo.asw.depth')).toBe(styles[1])
  expect(impactLayer('weapon.torpedo.mine.timer')).toBe(styles[1])
  expect(impactLayer('weapon.aa.pulse-laser.ii')).toBe(styles[2])
  expect(impactLayer('weapon.gun.rail.ultimate')).toBe(styles[3])
  expect(impactLayer('weapon.aircraft.bomb')).toBe(styles[4])
})

it('preserves the smoke tail after sparks expire and skips subpixel spray', () => {
  const save = vi.fn()
  const ctx = { save } as unknown as CanvasRenderingContext2D
  const layer = impactLayer('weapon.torpedo.depth')
  drawImpactCrown(ctx, layer, 80, .65, 1)
  drawImpactCrown(ctx, layer, 5, .12, 1)
  expect(save).not.toHaveBeenCalled()
})
