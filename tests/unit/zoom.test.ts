import { expect, it } from 'vitest'
import { CanvasRenderer } from '../../src/game/rendering/canvas'

it('doubles the previous widest combat view and preserves aim at the zoom limits', () => {
  const view: CanvasRenderer = Object.assign(Object.create(CanvasRenderer.prototype), {
    canvas: { width: 1280, height: 720 },
  })
  view.setCamera(8000, 8000)
  view.setTilt(.6)
  view.setZoom(.5)
  const previous = view.w2s(9000, 8000)[0] - 640
  view.setZoom(0)
  expect(view.getZoom()).toBe(.25)
  expect(view.w2s(9000, 8000)[0] - 640).toBeCloseTo(previous / 2)
  for (const level of [.25, 1.35, 2]) {
    view.setZoom(level)
    const [x, y] = view.s2w(...view.w2s(9500, 6300))
    expect(x).toBeCloseTo(9500)
    expect(y).toBeCloseTo(6300)
  }
  view.setZoom(3)
  expect(view.getZoom()).toBe(2)
})
