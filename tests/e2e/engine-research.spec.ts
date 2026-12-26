import { expect, test } from '@playwright/test'

test('ship systems shares funnel research with engines and unlocks the part in both design areas', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({ credits: 200 })))
  await page.reload()
  await page.keyboard.press('Enter')
  await page.locator('[data-panel="tech"]').click()
  await page.locator('[data-family="systems"]').click()
  const tabs = page.getByRole('group', { name: '艦船設備の種類' })
  const funnels = tabs.getByRole('button', { name: '煙突', exact: true })
  await funnels.click()
  await expect(funnels).toHaveAttribute('aria-pressed', 'true')
  await expect(tabs.locator('[aria-pressed=true]')).toHaveCount(1)
  const grid = page.getByRole('region', { name: '煙突の性能比較' })
  await expect(grid.locator('[data-develop]')).toHaveCount(14)
  await expect(grid.getByText('大型煙突VII', { exact: true })).toBeVisible()
  const upgrade = page.locator('[data-develop="part.funnel.small.2"]')
  await upgrade.click()
  await expect(upgrade).toBeDisabled()
  await expect(page.locator('[data-develop="part.funnel.small.3"]')).toBeEnabled()
  await page.locator('[data-family="engine"]').click()
  await page.getByRole('button', { name: /^排煙/ }).click()
  await expect(upgrade).toContainText('開発済')
  await expect(page.locator('.sd-campaign-summary strong')).toHaveText('130')
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.getByRole('button', { name: '母港へ', exact: true }).click()
  await page.locator('[data-panel="design"]').click()
  await page.getByRole('button', { name: '手動設計' }).click()
  for (const area of ['兵装設計', '機関設計']) {
    await page.getByRole('button', { name: area, exact: true }).click()
    await page.getByRole('searchbox').fill('小型煙突II')
    await page.locator('button.sd-hlg-part').click()
    await page.locator('.sd-hlg-cell--valid').first().click()
    await expect(page.locator('button.sd-hlg-component[aria-label^="小型煙突II"]')).toHaveCount(1)
    await page.getByRole('button', { name: '取り消し', exact: true }).click()
  }
})

test('engine research preserves separate boiler, turbine, gas and nuclear upgrades across reload', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({
    credits: 10000, shipClass: 'battleship',
  })))
  const grid = page.getByRole('region', { name: '機関の性能比較' })
  const model = (id: string) => grid.locator(`[data-develop="part.${id}"]`)
  const openResearch = async () => {
    await page.reload()
    await page.keyboard.press('Enter')
    await page.locator('[data-panel="tech"]').click()
    await page.locator('button[data-family="engine"]').click()
    await expect(grid.locator('[data-develop]')).toHaveCount(24)
  }
  await openResearch()
  for (const name of ['ボイラーI', 'タービンII', 'ボイラーVII', 'ガスタービンV', '原子力V']) {
    await expect(grid.getByText(name, { exact: true })).toBeVisible()
  }
  for (const family of ['boiler', 'turbine']) {
    await expect(model(family + '.light')).toContainText('開発済')
    await expect(model(family + '.light')).toBeDisabled()
    await expect(model(family + '.heavy')).toBeEnabled()
    await expect(model(family + '.3')).toBeDisabled()
    await expect(model(family + '.7')).toBeDisabled()
  }
  for (const family of ['gas', 'nuclear']) {
    await expect(model(family + '.1')).toBeEnabled()
    await expect(model(family + '.2')).toBeDisabled()
    await expect(model(family + '.5')).toBeDisabled()
  }
  const upgrades = [
    ['gas.1', 'gas.2'], ['nuclear.1', 'nuclear.2'],
    ['boiler.heavy', 'boiler.3'], ['turbine.heavy', 'turbine.3'],
  ] as const
  for (const [id, next] of upgrades) {
    await model(id).click()
    await expect(model(id)).toContainText('開発済')
    await expect(model(next)).toBeEnabled()
  }
  const exhaust = page.getByRole('button', { name: /^排煙/ })
  await exhaust.click()
  await expect(grid.locator('[data-develop]')).toHaveCount(14)
  await expect(grid.getByText('小型煙突I', { exact: true })).toBeVisible()
  await expect(grid.getByText('大型煙突VII', { exact: true })).toBeVisible()
  await expect(model('funnel.small')).toContainText('開発済')
  await expect(model('funnel.small')).toBeDisabled()
  await expect(model('funnel.large')).toBeEnabled()
  await expect(model('funnel.small.3')).toBeDisabled()
  await expect(model('funnel.large.2')).toBeDisabled()
  await model('funnel.small.2').click()
  await expect(model('funnel.small.3')).toBeEnabled()
  await model('funnel.large').click()
  await expect(model('funnel.large.2')).toBeEnabled()
  await expect(model('funnel.small.7')).toBeDisabled()
  await expect(model('funnel.large.7')).toBeDisabled()
  const credits = page.locator('.sd-campaign-summary strong')
  const balance = await credits.innerText()
  expect(Number(balance.replaceAll(',', ''))).toBe(10000 - 300 - 650 - 100 - 100 - 70 - 130)
  await openResearch()
  await expect(credits).toHaveText(balance)
  for (const [id, next] of upgrades) {
    await expect(model(id)).toBeDisabled()
    await expect(model(id)).toContainText('開発済')
    await expect(model(next)).toBeEnabled()
  }
  await exhaust.click()
  await expect(model('funnel.small.2')).toContainText('開発済')
  await expect(model('funnel.large')).toContainText('開発済')

  await page.getByRole('button', { name: '母港へ', exact: true }).click()
  await page.locator('[data-panel="design"]').click()
  await page.getByLabel('艦船選択').selectOption('hull.battleship.basic')
  await page.getByRole('button', { name: '手動設計' }).click()
  await page.getByRole('button', { name: '機関設計' }).click()
  for (const category of ['boiler', 'turbine']) {
    await page.locator('button.sd-hlg-component--' + category).click()
    await page.locator('.sd-selection-delete').click()
  }
  await expect(page.locator('.sd-btn-deploy')).toHaveText('要修正')
  await page.getByRole('searchbox').fill('ガスタービン')
  await page.locator('button.sd-hlg-part').click()
  // The wide battleship deck defaults to paired placement. Fit one researched turbine.
  await page.getByLabel('左右対称配置').uncheck()
  await page.getByRole('button', { name: '候補に置く' }).click()
  await expect(page.locator('button.sd-hlg-component[aria-label*="ガスタービン"]')).toHaveCount(1)
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await expect(page.locator('.sd-root')).toHaveCount(0)
  const parts = await page.evaluate(() => JSON.parse(localStorage.getItem('battleship-freeform-designer-v1')!).design.components
    .map((part: { partId: string }) => part.partId))
  expect(parts).toContain('part.gas.1')
  expect(parts).not.toContain('part.boiler.light')
  expect(parts).not.toContain('part.turbine.light')
})

test('locked research links to the matching gun without spending credits', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.locator('[data-panel="tech"]').click()
  await page.locator('[data-family="missile"]').click()
  await page.getByRole('button', { name: /前提の主砲の20.3〜25.4cm砲/ }).click()
  await expect(page.locator('[data-family="artillery"]')).toHaveAttribute('aria-pressed', 'true')
  const target = page.locator('.sd-direct-project [aria-pressed="true"]')
  await expect(target).toContainText('20.3〜25.4cm砲')
  await expect(target).toBeFocused()
  await expect(target).toBeInViewport()
  await page.locator('[data-family="engine"]').click()
  await page.getByRole('group', { name: '機関の列へ移動' }).getByText('原子力').click()
  const nuclear = page.locator('[data-model="part.nuclear.1"]')
  await expect(nuclear).toBeFocused()
  await expect(nuclear).toBeInViewport()
  await page.locator('[data-family="systems"]').click()
  await page.locator('[data-bridge-tab="aux"]').click()
  await page.getByRole('button', { name: /給弾・装填/ }).click()
  await page.getByRole('button', { name: '先に自動装填装置1へ' }).first().click()
  const loader = page.locator('.sd-national-row:focus')
  await expect(loader).toContainText('自動装填装置1')
  await expect(loader).toBeInViewport()
  await expect(page.locator('.sd-campaign[open] header strong')).toHaveText('0')
})
