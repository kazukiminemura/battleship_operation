import { expect, test } from '@playwright/test'

test('keeps the coast anchored through tracking, zoom and sortie changes while the surf moves', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const { IslandTerrainRenderer } = await import('/src/game/rendering/island-terrain.ts')
    const terrain = new IslandTerrainRenderer()
    const canvas = document.createElement('canvas')
    canvas.width = 520
    canvas.height = 256
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    const chart = [{ id: 'bay', x: 0, y: 0, rx: 100, ry: 90 }]
    const pixel = (x: number) => Array.from(ctx.getImageData(x, 128, 1, 1).data)
    const draw = (dx: number, zoom = 1, tick = 0, islands = chart) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      terrain.renderAll(ctx, islands, (x, y) => [162 + dx + x * zoom, 128 + y * zoom], tick)
      return pixel(162 + dx)
    }
    const initial = draw(0)
    let baked = initial
    const deadline = performance.now() + 5000
    while (performance.now() < deadline && baked.join() === initial.join()) {
      await new Promise(requestAnimationFrame)
      baked = draw(0)
    }
    const foam = () => ctx.getImageData(252, 104, 24, 48).data
    const first = foam()
    draw(0, 1, 44)
    const next = foam()
    const animated = first.some((value, i) => value !== next[i])
    const tracked = draw(37)
    const scrolled = draw(210)
    const land = pixel(452)[3]
    draw(210, .5)
    const water = pixel(452)[3]
    draw(0, 1, 0, [{ ...chart[0]!, x: 200 }])
    return { baked, tracked, scrolled, animated, land, water, previous: pixel(162)[3], current: pixel(362)[3] }
  })
  expect(result.tracked).toEqual(result.baked)
  expect(result.scrolled).toEqual(result.baked)
  expect(result.animated).toBe(true)
  expect(result.land).toBe(255)
  expect(result.water).toBe(0)
  expect(result.previous).toBe(0)
  expect(result.current).toBe(255)
})
