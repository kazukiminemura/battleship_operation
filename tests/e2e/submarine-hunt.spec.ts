import { expect, test } from '@playwright/test'

test('hunts submarines on the fourth campaign chart and unlocks the fifth after extraction', async ({ page }, info) => {
  test.setTimeout(100000)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('**/src/game/simulation/ticker.ts*', async route => {
    const response = await route.fetch()
    const body = (await response.text()).replace('this.accumulator += delta', 'this.accumulator += 0.6')
    await route.fulfill({ response, body })
  })
  await page.addInitScript(() => {
    const key = 'battleship-campaign-v1'
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ stage: 4, unlocked: 4 }))
    const draw = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (text.includes('護衛艦を残しても潜水艦')) this.canvas.dataset.brief = text
      if (text.includes('潜水艦撃破') && text.includes('浮上中')) this.canvas.dataset.surface = text
      if (text.includes('潜水艦撃破') && text.includes('潜航中')) this.canvas.dataset.dive = text
      if (text.includes('母港で次の海域の準備')) this.canvas.dataset.result = text
      draw.call(this, text, x, y, maxWidth)
    }
  })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.locator('[data-panel="sea"]').click()
  await expect(page.getByRole('button', { name: '潜水艦撃破を選ぶ' })).toHaveCount(0)
  await expect(page.locator('.sd-operation')).toContainText('潜水艦2隻')
  await page.screenshot({ path: info.outputPath('orders.png') })
  await page.reload()
  await page.keyboard.press('Enter')
  await expect(page.locator('.home-port footer')).toContainText('潜水艦撃破')
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  const canvas = page.locator('#game-canvas')
  await expect(canvas).toHaveAttribute('data-brief', /潜水艦2隻/, { timeout: 15000 })
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-surface', /0 \/ 2/, { timeout: 30000 })
  await page.screenshot({ path: info.outputPath('contact.png') })
  await expect(canvas).toHaveAttribute('data-dive', /潜航中/, { timeout: 20000 })
  await expect(canvas).toHaveAttribute('data-result', /次の海域の準備/, { timeout: 50000 })
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('battleship-campaign-v1')!))
  expect(saved).toMatchObject({ stage: 5, unlocked: 5 })
  expect(saved.credits).toBeGreaterThan(0)
  expect(saved.huntReturnStage).toBeUndefined()
})
