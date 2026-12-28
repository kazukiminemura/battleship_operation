import { describe, expect, it, vi } from 'vitest'
import { renderProjectile } from '../../src/game/rendering/projectile-renderer'
import { blastRadius } from '../../src/game/simulation/projectile-blast'
import { TICKS_PER_SECOND } from '../../src/game/simulation/ticker'
import type { ProjectileEntity } from '../../src/game/simulation/types'

function render(kind: string, moving = false, remaining = 60) {
  const shot: ProjectileEntity = {
    id: 'shot', kind: 'projectile', ownerId: 'ship.player', weaponType: 'torpedo',
    weaponId: 'weapon.torpedo.mine.' + kind, pos: { x: 10, y: 20, z: 0 },
    vel: { x: moving ? 8 : 0, y: 0, z: 0 }, damage: 195, maxHeight: 0,
    initialLifetime: 120, lifetime: remaining, destroyed: false,
  }
  const ctx = {
    canvas: { width: 640, height: 480 }, ellipse: vi.fn(), fillText: vi.fn(),
    scale: vi.fn(), createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    arc: vi.fn(), save: vi.fn(), restore: vi.fn(), translate: vi.fn(), rotate: vi.fn(),
    moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(), fill: vi.fn(), beginPath: vi.fn(),
    strokeText: vi.fn(), fillRect: vi.fn(), setLineDash: vi.fn(),
  }
  renderProjectile(ctx as unknown as CanvasRenderingContext2D, { scale: .2, tiltFactor: .6 },
    (x, y) => [100 + (x - y) * .2, 100 + (x + y) * .12], shot)
  return ctx
}

describe('mine deployment indicators', () => {
  it('shows a wake without a countdown or radius during transit', () => {
    const ctx = render('timer', true)
    expect(ctx.createLinearGradient).toHaveBeenCalled()
    // The casing has waterline ripples, but no world-space trigger circle in transit.
    expect(ctx.ellipse.mock.calls.every(([, , rx]) => rx < 2)).toBe(true)
    expect(ctx.createRadialGradient).toHaveBeenCalled()
    expect(ctx.setLineDash).not.toHaveBeenCalled()
    expect(ctx.fillText).not.toHaveBeenCalled()
  })

  it.each([['contact', 30], ['field', 30], ['guided', 75], ['timer', blastRadius(195)]] as const)(
    'projects the %s footprint after deployment', (kind, radius) => {
      const ctx = render(kind)
      expect(ctx.createLinearGradient).not.toHaveBeenCalled()
      const [, , rx, ry] = ctx.ellipse.mock.calls[0]!
      expect(rx).toBeCloseTo(radius * .2 * Math.SQRT2)
      expect(ry).toBeCloseTo(rx * .6)
      expect(ctx.fillText).toHaveBeenCalledTimes(kind === 'timer' ? 1 : 0)
      if (kind === 'timer' || kind === 'guided') {
        expect(ctx.setLineDash).toHaveBeenCalledWith(kind === 'timer' ? [5, 3] : [2, 2])
        expect(ctx.setLineDash).toHaveBeenLastCalledWith([])
      }
    })

  it('counts down from the simulated remaining ticks without displaying zero early', () => {
    expect(render('timer', false, 4 * TICKS_PER_SECOND).fillText.mock.calls[0]![0]).toBe('4.0s')
    expect(render('timer', false, 1).fillText.mock.calls[0]![0]).toBe('0.1s')
  })
})
