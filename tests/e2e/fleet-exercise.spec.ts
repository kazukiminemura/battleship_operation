import { expect, test } from '@playwright/test'

test('title exercise accepts up to 300 ships and returns without campaign rewards', async ({ page }, info) => {
  await page.goto('/')
  const enter = page.getByRole('button', { name: '艦隊演習' })
  await enter.click()
  const count = page.getByRole('spinbutton', { name: /合計艦数/ })
  await expect(count).toHaveValue('300')
  await count.fill('301')
  await page.getByRole('button', { name: '演習開始' }).click()
  await expect(count).toBeVisible()
  await count.fill('300')
  await expect(page.getByRole('dialog')).toContainText('敵299隻')
  await page.screenshot({ path: info.outputPath('exercise.png') })
  const save = () => page.evaluate(() => localStorage.getItem('battleship-campaign-v1'))
  const before = await save()
  await count.press('Enter')
  await expect(page.locator('#debug-fps')).toHaveText(/\d+\.\d FPS/, { timeout: 20000 })
  await expect(enter).toBeHidden()
  await page.keyboard.press('Control+Shift+KeyD')
  await expect(enter).toBeVisible()
  expect(await save()).toEqual(before)
})

test('title actions stay separated and clickable at 4K and after resizing', async ({ page }, info) => {
  await page.setViewportSize({ width: 3840, height: 2160 })
  await page.goto('/')
  const reset = page.locator('#game-reset')
  const exercise = page.locator('#fleet-exercise')
  for (const [width, height] of [[3840, 2160], [2560, 1440], [1280, 720], [375, 812]] as const) {
    await page.setViewportSize({ width, height })
    await expect(reset).toBeInViewport({ ratio: 1 })
    await expect(exercise).toBeInViewport({ ratio: 1 })
    const a = (await reset.boundingBox())!
    const b = (await exercise.boundingBox())!
    expect(b.y - a.y - a.height).toBeGreaterThanOrEqual(7)
    expect(b.height).toBeCloseTo(a.height, 0)
    if (width === 3840) {
      expect(a.height).toBeGreaterThanOrEqual(88)
      await page.locator('.title-actions').screenshot({ path: info.outputPath('title-4k.png') })
      for (const action of [reset, exercise]) {
        await action.click()
        await expect(page.getByRole('dialog')).toBeVisible()
        await page.keyboard.press('Escape')
      }
    }
  }
})
