import { expect, it, vi } from 'vitest'
import { drawEnergyTrace, renderEnergyImpacts } from '../../src/game/rendering/energy-traces'
import type { CombatEvent } from '../../src/game/simulation/types'

const project = (x: number, y: number): [number, number] => [x, y]
const start = { x: 0, y: 0, z: 0 }
const end = { x: 800, y: 0, z: 0 }

function context() {
  const gradient = () => ({ addColorStop: vi.fn() })
  return {
    save: vi.fn(), restore: vi.fn(), translate: vi.fn(), rotate: vi.fn(), ellipse: vi.fn(),
    beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(), fill: vi.fn(),
    createLinearGradient: gradient, createRadialGradient: gradient, fillRect: vi.fn(),
  } as unknown as CanvasRenderingContext2D
}

it('limits the rail trail to the last 64 pixels and keeps the head at the simulated position', () => {
  const ctx = context()
  drawEnergyTrace(ctx, project, start, end, false, 1)
  expect(ctx.translate).toHaveBeenCalledWith(800, 0)
  expect(ctx.moveTo).toHaveBeenCalledWith(-64, 0)
  drawEnergyTrace(ctx, project, start, { ...end, x: 12 }, false, 1)
  expect(ctx.moveTo).toHaveBeenCalledWith(-12, 0)
})

it('moves the optical pulse to the actual impact point and fades without replaying', () => {
  const ctx = context()
  const event: CombatEvent = { type: 'weapon.hit', weaponId: 'weapon.gun.laser', tick: 20,
    launchPosition: start, position: end }
  for (let tick = 19; tick <= 28; tick++) renderEnergyImpacts(ctx, project, [event], tick)
  expect(vi.mocked(ctx.translate).mock.calls.map(([x]) => x)).toEqual([200, 400, 600, 800, 800, 800, 800])
})

it('connects the focused laser to its muzzle and limits electrical arcs to the rail wake', () => {
  const ctx = context()
  const event: CombatEvent = { type: 'weapon.hit', tick: 1, launchPosition: start, position: end }
  renderEnergyImpacts(ctx, project, [{ ...event, weaponId: 'weapon.gun.laser.focus' }], 4)
  expect(ctx.translate).toHaveBeenCalledWith(-800, 0)
  expect(ctx.fillRect).toHaveBeenCalledWith(-800, -2, 800, 4)
  const rail = context()
  renderEnergyImpacts(rail, project, [{ ...event, weaponId: 'weapon.gun.railgun' }], 1)
  expect(rail.translate).toHaveBeenCalledWith(800, 0)
  const xs = vi.mocked(rail.lineTo).mock.calls.map(([x]) => x)
  expect(Math.min(...xs)).toBe(-156)
  expect(Math.max(...xs)).toBeLessThanOrEqual(0)
})
