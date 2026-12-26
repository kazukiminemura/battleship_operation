import { expect, test } from '@playwright/test'

test('final victory shows the ending and credits before the next lap', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    localStorage.setItem('battleship-campaign-v1', JSON.stringify({ stage: 60, unlocked: 60 }))
  })
  // Skip the approach and simulate the last sinking. Leave the actual extraction
  // check in place until the test moves the ship into its assigned zone.
  await page.route('**/src/game/simulation/mission.ts*', async route => {
    const response = await route.fetch()
    const body = (await response.text()).replace('function beginExtraction(state) {', `function beginExtraction(state) {
      state.entryPath = []
      for (const ship of state.entities.values()) {
        if (ship.kind === 'ship' && ship.team === 'enemy') ship.destroyed = true
      }
      if (state.extraction) {
        document.documentElement.dataset.extracting = 'true'
        if (document.documentElement.dataset.arrive) {
          state.entities.get('ship.player').pos = { ...state.extraction.target }
        }
      }`)
    await route.fulfill({ response, body })
  })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  await page.keyboard.press('Space')
  const ending = page.getByRole('dialog', { name: 'エンディング' })
  await expect(page.locator('html')).toHaveAttribute('data-extracting', 'true', { timeout: 15000 })
  await expect(ending).toBeHidden()
  const pending = await page.evaluate(() => JSON.parse(localStorage.getItem('battleship-campaign-v1') ?? '{}'))
  expect(pending.stage).toBe(60)
  expect(pending.laps ?? 0).toBe(0)
  await page.evaluate(() => { document.documentElement.dataset.arrive = 'true' })
  await expect(ending).toBeVisible({ timeout: 18000 })
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  await expect(ending.getByText('全便、定刻どおり。')).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('ending.png'), animations: 'disabled' })
  await page.keyboard.press('n')
  await page.keyboard.press('Enter')
  await expect(ending.locator('#music-credit')).toContainText('OpenAI Sound')
  await page.setViewportSize({ width: 375, height: 667 })
  await page.screenshot({ path: testInfo.outputPath('credits.png'), animations: 'disabled' })
  const done = ending.getByRole('button', { name: '戦果を見る' })
  await expect(done).toBeInViewport()
  await done.click()
  await expect(ending).toBeHidden()
  await page.screenshot({ path: testInfo.outputPath('results.png') })
  await page.keyboard.press('n')
  await expect(page.getByRole('button', { name: '出撃', exact: true })).toBeVisible({ timeout: 10000 })
  const progress = await page.evaluate(() => JSON.parse(localStorage.getItem('battleship-campaign-v1')!))
  expect(progress).toMatchObject({ laps: 1, stage: 1 })
})
