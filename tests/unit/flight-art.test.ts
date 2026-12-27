import { expect, it, vi } from 'vitest'
import { drawFlightBody } from '../../src/game/rendering/flight-art'
import { drawMunition } from '../../src/game/rendering/munition-art'
import type { ProjectileEntity } from '../../src/game/simulation/types'

vi.mock('../../src/game/rendering/flight-art', () => ({ drawFlightBody: vi.fn(() => true) }))

it.each([
  ['gun', 'weapon.gun.406mm.he', ['HE']],
  ['gun', 'weapon.gun.460mm', ['AP']],
  ['gun', 'weapon.aircraft.bomb', ['bomb']],
  ['torpedo', 'weapon.torpedo.533mm.basic', ['torpedo']],
  ['aa', 'weapon.aa.sam.cl', ['sam']],
  ['missile', 'weapon.missile.rocket.20cm', ['rocket']],
  ['missile', 'weapon.missile.balloon', ['balloon', 'bomb']],
  ['gun', 'weapon.secondary.arrow', ['arrow']],
  ['aa', 'weapon.aa.chaff', ['rocket']],
  ['gun', 'weapon.secondary.signal', []],
] as const)('selects the flight bodies for %s / %s', (weaponType, weaponId, expected) => {
  vi.mocked(drawFlightBody).mockClear()
  const ctx = {
    createLinearGradient: () => ({ addColorStop() {} }),
    save() {}, restore() {}, beginPath() {}, translate() {}, scale() {}, moveTo() {}, lineTo() {},
    arc() {}, bezierCurveTo() {}, quadraticCurveTo() {}, fill() {}, stroke() {}, fillRect() {}, closePath() {},
  } as unknown as CanvasRenderingContext2D
  drawMunition(ctx, { weaponId, weaponType } as ProjectileEntity, 14, 2, 10, 8)
  expect(vi.mocked(drawFlightBody).mock.calls.map(([, sprite]) => sprite)).toEqual(expected)
})
