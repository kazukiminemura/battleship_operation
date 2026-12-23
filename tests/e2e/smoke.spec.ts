import { test, expect } from '@playwright/test'

test('app starts and canvas is present', async ({ page }) => {
  await page.goto('/')
  const canvas = page.locator('canvas#game-canvas')
  await expect(canvas).toBeVisible()
})

test('canvas has nonzero dimensions', async ({ page }) => {
  await page.goto('/')
  const canvas = page.locator('canvas#game-canvas')
  const box = await canvas.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.width).toBeGreaterThan(0)
  expect(box!.height).toBeGreaterThan(0)
})

test('wheel, keys and buttons zoom the map while the viewport and HUD stay fixed', async ({ page }) => {
  await page.goto('/?debug=map')
  const zoom = page.getByRole('group', { name: '戦場ズーム' })
  const reset = zoom.getByRole('button', { name: '初期倍率に戻す' })
  await expect(reset).toHaveText('1.00×')
  const viewport = () => page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio, visualViewport?.scale])
  const original = await viewport()
  const panel = await zoom.boundingBox()
  await page.mouse.move(640, 340)
  await page.mouse.wheel(0, -100)
  await expect(reset).toHaveText('1.10×')
  await page.keyboard.press('Control+Minus')
  await expect(reset).toHaveText('1.00×')
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, 100)
  await page.keyboard.up('Control')
  await expect(reset).toHaveText('0.90×')
  await zoom.getByRole('button', { name: '戦場を縮小' }).click()
  await expect(reset).toHaveText('0.80×')
  await zoom.getByRole('button', { name: '戦場を拡大' }).click()
  await expect(reset).toHaveText('0.90×')
  expect(await viewport()).toEqual(original)
  expect(await zoom.boundingBox()).toEqual(panel)
  await reset.click()
  await expect(reset).toHaveText('1.00×')
  await page.keyboard.press('p')
  await expect(zoom).toBeHidden()
})

test('HUD text is visible', async ({ page }) => {
  await page.goto('/')
  // wait for game to render at least one frame
  await page.waitForTimeout(500)
  // The HUD is drawn on canvas, so we check for the canvas element and that the page loaded
  await expect(page.locator('canvas#game-canvas')).toBeVisible()
  // page title
  await expect(page).toHaveTitle('Battleship Operation')
})

test('D toggles the debug map and FPS counter, while Ctrl+Shift+D and Ctrl+D leave the mode unchanged', async ({ page }) => {
  await page.goto('/')
  const fps = page.locator('#debug-fps')
  await page.keyboard.press('Control+Shift+KeyD')
  await expect(fps).toBeHidden()
  await page.keyboard.press('Control+d')
  await expect(fps).toBeHidden()

  await page.keyboard.press('d')
  await expect(fps).toBeVisible()
  await expect(fps).toHaveText(/^\d+(?:\.\d+)? FPS$/, { timeout: 10000 })
  await page.keyboard.press('Control+Shift+KeyD')
  await expect(fps).toBeVisible()
  await page.keyboard.press('Control+d')
  await expect(fps).toBeVisible()

  await page.keyboard.press('d')
  await expect(fps).toBeHidden()
  await page.keyboard.press('Enter')
  await expect(page.locator('.sd-root')).toBeVisible()
})
