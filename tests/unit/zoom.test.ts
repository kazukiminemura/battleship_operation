import { expect, it } from 'vitest'
import { CanvasRenderer } from '../../src/game/rendering/canvas'

it('uses the previous half-scale view at 1x and preserves aim at the zoom limits', () => {
  const view: CanvasRenderer = Object.assign(Object.create(CanvasRenderer.prototype), {
    canvas: { width: 1280, height: 720 },
  })
  view.setCamera(8000, 8000)
  view.setTilt(.6)
  view.setZoom(1)
  const previous = 1000 * Math.min(1280 / 6200, (720 - 134 - 32) / 3500) * .5
  expect(view.w2s(9000, 8000)[0] - 640).toBeCloseTo(previous)
  view.setZoom(0)
  expect(view.getZoom()).toBe(.5)
  expect(view.w2s(9000, 8000)[0] - 640).toBeCloseTo(previous / 2)
  for (const level of [.5, 1, 4]) {
    view.setZoom(level)
    const [x, y] = view.s2w(...view.w2s(9500, 6300))
    expect(x).toBeCloseTo(9500)
    expect(y).toBeCloseTo(6300)
  }
  view.setZoom(5)
  expect(view.getZoom()).toBe(4)
})
