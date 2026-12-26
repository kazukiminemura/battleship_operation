import { expect, it } from 'vitest'
import { CanvasRenderer } from '../../src/game/rendering/canvas'

it('uses the former 1.5x view at 1x and preserves aim at the zoom limits', () => {
  const view: CanvasRenderer = Object.assign(Object.create(CanvasRenderer.prototype), {
    canvas: { width: 1280, height: 720 },
  })
  view.setCamera(8000, 8000)
  view.setTilt(.6)
  view.setZoom(1)
  const previous = 1000 * Math.min(1280 / 12400, (720 - 134 - 32) / 7000)
  expect(view.w2s(9000, 8000)[0] - 640).toBeCloseTo(previous * 1.5)
  view.setZoom(0)
  expect(view.getZoom()).toBe(.5)
  expect(view.w2s(9000, 8000)[0] - 640).toBeCloseTo(previous * .75)
  for (const level of [.5, 1, 4]) {
    view.setZoom(level)
    const [x, y] = view.s2w(...view.w2s(9500, 6300))
    expect(x).toBeCloseTo(9500)
    expect(y).toBeCloseTo(6300)
  }
  view.setZoom(5)
  expect(view.getZoom()).toBe(4)
})

it.each([[390, 844], [844, 390], [568, 320]])('keeps touch aim aligned at %i x %i', (width, height) => {
  const view: CanvasRenderer = Object.assign(Object.create(CanvasRenderer.prototype), {
    canvas: { width, height },
  })
  view.setCamera(8000, 8000)
  view.setTilt(.6)
  for (const zoom of [.5, 1, 4]) {
    view.setZoom(zoom)
    const [cx, cy] = view.w2s(8000, 8000)
    const previous = Math.min(width / 6900, (height - 52 - (width < 620 ? 106 : 56)) / 4400)
    expect(view.w2s(9000, 8000)[0] - cx).toBeCloseTo(1000 * previous * 1.5 * zoom)
    expect(cx).toBeCloseTo(width / 2)
    expect(cy).toBeGreaterThan(100)
    expect(cy).toBeLessThan(height - 106)
    const point = [width * .68, height * .43] as const
    const [x, y] = view.w2s(...view.s2w(...point))
    expect(x).toBeCloseTo(point[0])
    expect(y).toBeCloseTo(point[1])
  }
})
