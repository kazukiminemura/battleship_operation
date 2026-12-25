import { expect, test } from '@playwright/test'

test('convoy briefing, fleet commands, damage control and smoke work on a saved ship', async ({ page }, info) => {
  await page.addInitScript(() => {
    localStorage.setItem('battleship-campaign-v1', JSON.stringify({ stage: 5, unlocked: 5, escorts: ['guard'] }))
    const draw = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (text.includes('輸送船')) this.canvas.dataset.convoy = text
      draw.call(this, text, x, y, maxWidth)
    }
  })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.locator('[data-panel="sea"]').click()
  await page.getByLabel('作戦難度').selectOption('elite')
  await page.getByRole('button', { name: '閉じる', exact: true }).click()
  await page.locator('[data-panel="fleet"]').click()
  await expect(page.getByRole('heading', { name: '艦歴・勲章' })).toBeVisible()
  await page.getByRole('heading', { name: '図鑑' }).scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('career.png') })
  await page.getByRole('button', { name: '閉じる', exact: true }).click()
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  const canvas = page.locator('#game-canvas')
  await expect(canvas).toHaveAttribute('data-convoy', /輸送船.*30秒/)
  await page.keyboard.press('Space')
  await expect(canvas).toHaveAttribute('data-convoy', /輸送船.*%/)
  const bridge = page.getByRole('group', { name: '艦橋指令' })
  await page.keyboard.press('g')
  await expect(bridge).toContainText('前衛')
  await bridge.getByRole('button', { name: /前衛/ }).click()
  await expect(bridge).toContainText('護衛')
  await page.keyboard.press('c')
  await expect(bridge).toContainText('消火')
  await page.keyboard.press('x')
  await expect(bridge.getByRole('button', { name: /煙幕中/ })).toBeDisabled()
  await page.screenshot({ path: info.outputPath('convoy.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  await bridge.getByRole('button', { name: '指令' }).click()
  await bridge.getByRole('button', { name: /消火/ }).click()
  await expect(bridge).toContainText('排水')
  await page.screenshot({ path: info.outputPath('mobile.png') })
  await page.keyboard.press('p')
  await expect(bridge).toBeHidden()
})

test('night route uses its own chart, settles salvage and retains the crew on return', async ({ page }, info) => {
  test.setTimeout(90000)
  // Render once per simulated second on software WebGL. Keep every simulation
  // tick, AI decision, collision, award and screen transition intact.
  await page.route('**/src/game/simulation/ticker.ts*', async route => {
    const response = await route.fetch()
    const body = (await response.text()).replace('this.accumulator += delta', 'this.accumulator += 1')
    expect(body).toContain('this.accumulator += 1')
    await route.fulfill({ response, body })
  })
  await page.addInitScript(() => {
    localStorage.setItem('battleship-campaign-v1', JSON.stringify({
      stage: 1, unlocked: 30, laps: 1, career: { difficulty: 'night' },
      levels: { guns: 5, hull: 5, reload: 5 }, escorts: ['guard', 'torpedo', 'aa'],
    }))
    const draw = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (text.includes('双礁水道')) this.canvas.dataset.reef = text
      if (text.includes('乗員Lv.')) this.canvas.dataset.crew = text
      draw.call(this, text, x, y, maxWidth)
    }
  })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  const canvas = page.locator('#game-canvas')
  await expect(canvas).toHaveAttribute('data-reef', /双礁水道/)
  await page.screenshot({ path: info.outputPath('reef.png') })
  await page.keyboard.press('Space')
  await expect(page.getByRole('group', { name: '艦橋指令' })).toBeVisible({ timeout: 10000 })
  await page.screenshot({ path: info.outputPath('channel.png') })
  await expect(canvas).toHaveAttribute('data-crew', /乗員Lv.1.*部品\+8/, { timeout: 65000 })
  await page.screenshot({ path: info.outputPath('salvage.png') })
  await page.keyboard.press('n')
  await page.locator('[data-panel="fleet"]').click()
  await expect(page.getByRole('dialog')).toContainText('出撃 1 ／ 勝利 1')
})
