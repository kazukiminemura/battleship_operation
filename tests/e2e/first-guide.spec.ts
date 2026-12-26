import { expect, test } from '@playwright/test'

test('first visit connects all four stations and allows replay or skip', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await expect(page.locator('.home-port [data-recommended=true]')).toHaveAttribute('data-panel', 'design')
  for (const station of ['design', 'fleet', 'tech', 'sea', 'port']) {
    await page.locator('.sd-guide-next').click()
    await expect(page.locator('.sd-guide')).toHaveAttribute('data-step', station)
  }
  await expect(page.locator('.sd-guide')).toContainText('出撃')
  await page.reload()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: '母港ガイド' }).click()
  await page.getByRole('button', { name: 'スキップ' }).click()
  await expect(page.locator('.sd-guide')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '出撃', exact: true })).toBeEnabled()
})

test('first battle guides the player through reservation, combat and smoke reload', async ({ page }, info) => {
  test.setTimeout(90000)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('**/src/game/simulation/ticker.ts*', async route => {
    const response = await route.fetch()
    const body = (await response.text()).replace('this.accumulator += delta', 'this.accumulator += (window.fast ? 2 : delta)')
    await route.fulfill({ response, body })
  })
  await page.addInitScript(() => {
    const draw = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (text === 'F キーで一斉射撃を予約' || text.includes('予約済み') || text.includes('交戦｜')) this.canvas.dataset.guide = text
      if (text === '敵艦') this.canvas.dataset.enemy = text
      if (text === '自艦') this.canvas.dataset.ownShip = this.font
      if (text === 'ALLY') this.canvas.dataset.ally = text
      return draw.call(this, text, x, y, maxWidth)
    }
  })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await expect(page.locator('.home-port')).toHaveCount(0)
  await page.keyboard.press('Enter')
  const canvas = page.locator('#game-canvas')
  await expect(canvas).toHaveAttribute('data-guide', /一斉射撃を予約/, { timeout: 15000 })
  await expect(canvas).toHaveAttribute('data-own-ship', /12px/)
  expect(await canvas.getAttribute('data-ally')).toBeNull()
  await page.keyboard.press('f')
  await expect(canvas).toHaveAttribute('data-guide', /予約済み/)
  const bar = page.locator('.bridge-skills progress')
  await expect(bar).toBeVisible()
  await expect.poll(() => bar.evaluate(node => (node as HTMLProgressElement).position)).toBe(1)
  await page.keyboard.press('x')
  await expect.poll(() => bar.evaluate(node => (node as HTMLProgressElement).position)).toBeLessThan(.5)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator('.smoke-summary')).toContainText('秒')
  await expect(page.locator('.smoke-summary progress')).toBeVisible()
  await page.evaluate(() => { Object.assign(window, { fast: true }) })
  await expect(canvas).toHaveAttribute('data-guide', /交戦｜/, { timeout: 30000 })
  await expect(canvas).toHaveAttribute('data-enemy', '敵艦', { timeout: 30000 })
  await expect(page.locator('.smoke-summary')).toContainText('OK')
  await page.screenshot({ path: info.outputPath('engagement.png') })
  await expect.poll(() => page.evaluate(() => localStorage.getItem('battleship-battle-guide-v1')), { timeout: 45000 }).toBe('done')
})
