import { expect, test } from '@playwright/test'

test('islands remain visible until the worker supplies a reusable surface', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const { IslandTerrainRenderer } = await import('/src/game/rendering/island-terrain.ts')
    const terrain = new IslandTerrainRenderer()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    const island = { id: 'coast', x: 64, y: 64, rx: 50, ry: 45 }
    const draw = (offset: number) => {
      ctx.clearRect(0, 0, 128, 128)
      terrain.render(ctx, island, (x: number, y: number) => [x + offset, y], 0)
      return Array.from(ctx.getImageData(64 + offset, 64, 1, 1).data)
    }
    const initial = draw(0)
    let baked = initial
    const deadline = performance.now() + 5000
    while (performance.now() < deadline && baked.join() === initial.join()) {
      await new Promise(requestAnimationFrame)
      baked = draw(0)
    }
    return { initial, baked, moved: draw(10), sea: ctx.getImageData(0, 0, 1, 1).data[3] }
  })
  expect(result.initial[3]).toBe(255)
  expect(result.baked[3]).toBe(255)
  expect(result.baked).not.toEqual(result.initial)
  expect(result.moved).toEqual(result.baked)
  expect(result.sea).toBe(0)
})
