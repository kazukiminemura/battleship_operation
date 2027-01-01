import { expect, it } from 'vitest'
import { CanvasRenderer } from '../../src/game/rendering/canvas'
import { maxCombatZoom, minCombatZoom, nextCombatZoom } from '../../src/game/rendering/battle-viewport'
import { WORLD_SIZE } from '../../src/game/simulation/movement'

it('uses the former 4× view at 1× while preserving chart coverage and close-up aim', () => {
  const view: CanvasRenderer = Object.assign(Object.create(CanvasRenderer.prototype), {
    canvas: { width: 1280, height: 720 },
  })
  view.setCamera(8000, 8000)
  view.setTilt(.6)
  const former1x = 1000 * Math.min(1280 / 12400, (720 - 134 - 32) / 7000) * 1.5 / 4
  view.setZoom(1)
  expect(view.w2s(9000, 8000)[0] - 640).toBeCloseTo(former1x * 4)
  view.setZoom(.25)
  expect(view.w2s(9000, 8000)[0] - 640).toBeCloseTo(former1x)
  view.setZoom(0)
  expect(view.getZoom()).toBe(minCombatZoom)
  view.setCamera(0, 0)
  for (const x of [0, WORLD_SIZE]) for (const y of [0, WORLD_SIZE]) {
    const [sx, sy] = view.w2s(x, y)
    expect(sx).toBeGreaterThan(0)
    expect(sx).toBeLessThan(1280)
    expect(sy).toBeGreaterThan(134)
    expect(sy).toBeLessThan(720 - 32)
  }
  for (const level of [minCombatZoom, .25, 1, maxCombatZoom]) {
    view.setZoom(level)
    const [x, y] = view.s2w(...view.w2s(9500, 6300))
    expect(x).toBeCloseTo(9500)
    expect(y).toBeCloseTo(6300)
  }
  view.setZoom(100)
  expect(view.getZoom()).toBe(maxCombatZoom)
  expect(view.w2s(1000, 0)[0] - 640).toBeCloseTo(former1x * 16)
})

it('supports reversible zoom steps all the way from full-chart to close-up', () => {
  let zoom = minCombatZoom
  expect(nextCombatZoom(zoom, -1)).toBe(zoom)
  while (zoom < maxCombatZoom) {
    const next = nextCombatZoom(zoom, 1)
    expect(next).toBeGreaterThan(zoom)
    expect(nextCombatZoom(next, -1)).toBe(zoom)
    zoom = next
  }
  expect(nextCombatZoom(zoom, 1)).toBe(zoom)
})

// The 568px landscape layout now fits one row, leaving 50px more sea for aiming.
it.each([[390, 844, 106], [844, 390, 56], [568, 320, 56], [520, 320, 56], [568, 720, 106]])('keeps touch aim aligned at %i x %i', (width, height, bottom) => {
  const view: CanvasRenderer = Object.assign(Object.create(CanvasRenderer.prototype), {
    canvas: { width, height },
  })
  view.setCamera(8000, 8000)
  view.setTilt(.6)
  for (const zoom of [minCombatZoom, .25, 1, maxCombatZoom]) {
    view.setZoom(zoom)
    const [cx, cy] = view.w2s(8000, 8000)
    const previous = Math.min(width / 6900, (height - 52 - bottom) / 4400)
    expect(view.w2s(9000, 8000)[0] - cx).toBeCloseTo(1000 * previous * 1.5 * zoom)
    expect(cx).toBeCloseTo(width / 2)
    expect(cy).toBeGreaterThan(100)
    expect(cy).toBeCloseTo(52 + (height - 52 - bottom) * .54)
    const point = [width * .68, height * .43] as const
    const [x, y] = view.w2s(...view.s2w(...point))
    expect(x).toBeCloseTo(point[0])
    expect(y).toBeCloseTo(point[1])
  }
})
