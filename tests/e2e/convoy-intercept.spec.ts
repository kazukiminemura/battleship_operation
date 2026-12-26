import { expect, test } from '@playwright/test'

test('the third sortie identifies the freighters and counts them separately from escorts', async ({ page }, info) => {
  test.setTimeout(60000)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  // Advance the long approach in fixed ticks even on software-rendered Chromium.
  await page.route('**/src/game/simulation/ticker.ts*', async route => {
    const response = await route.fetch()
    const body = (await response.text()).replace('this.accumulator += delta', 'this.accumulator += 0.5')
    await route.fulfill({ response, body })
  })
  await page.addInitScript(() => {
    localStorage.setItem('battleship-campaign-v1', JSON.stringify({ stage: 3, unlocked: 3 }))
    const draw = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (text.includes('護衛の撃沈は任意')) this.canvas.dataset.brief = text
      if (text.startsWith('輸送船撃破') && text.includes('/')) this.canvas.dataset.goal = text
      if (text === '輸送船' && x > 280 && x < this.canvas.width - 80) this.canvas.dataset.cargo = text
      draw.call(this, text, x, y, maxWidth)
    }
  })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.locator('[data-panel="sea"]').click()
  await expect(page.locator('.sd-operation')).toContainText('輸送船3隻を沈めよ')
  await page.getByRole('button', { name: '母港へ', exact: true }).click()
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  const canvas = page.locator('#game-canvas')
  await expect(canvas).toHaveAttribute('data-brief', /輸送船3隻/)
  await page.screenshot({ path: info.outputPath('briefing.png') })
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-goal', /0 \/ 3/, { timeout: 40000 })
  await expect(canvas).toHaveAttribute('data-cargo', '輸送船', { timeout: 10000 })
  await page.screenshot({ path: info.outputPath('convoy.png') })
})
