import { expect, test } from '@playwright/test'

test('choose night difficulty and equip and retain legacy prototype shells in technology development', async ({ page }, info) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('battleship-campaign-v1')) localStorage.setItem('battleship-campaign-v1', JSON.stringify({
      laps: 1, unlocked: 60, owned: ['prototype'], career: { scrap: 12, plans: 2, weapons: ['weapon.gun.127mm.twin'] },
    }))
  })
  for (const first of [true, false]) {
    await page.goto('/')
    const canvas = page.locator('#game-canvas')
    await expect(canvas).toBeVisible()
    await page.waitForTimeout(500)
    const box = (await canvas.boundingBox())!
    await page.mouse.click(box.x + box.width / 2, box.y + box.height * .67)
    await page.locator('[data-panel="sea"]').click()
    await expect(page.locator('.dock-transition')).toHaveCount(0)
    const mode = page.getByRole('combobox', { name: '作戦難度' })
    if (first) await mode.selectOption('night')
    await expect(mode).toHaveValue('night')
    if (first) {
      const sea = page.getByRole('combobox', { name: '出撃海域' })
      await sea.selectOption('60')
      await expect(page.locator('.sd-operation')).toContainText('潜水空母 VII型×1')
      await sea.selectOption('5')
      await expect(page.locator('.sd-operation')).toContainText('水雷艇 原型×1')
      await expect(page.getByRole('dialog', { name: '作戦海図', exact: true })).toContainText('輸送船を30秒守る')
    }
    const facilities = page.getByRole('navigation', { name: '施設移動' })
    await facilities.getByRole('button', { name: '技術開発' }).click()
    await page.getByRole('button', { name: 'レア装備', exact: true }).click()
    if (first) {
      await expect(page.getByRole('heading', { name: 'ボス撃沈報酬' })).toBeVisible()
      await expect(page.getByRole('button', { name: /試作する/ })).toHaveCount(0)
      await expect(page.locator('.sd-relic-grid [data-owned="false"]')).toHaveCount(16)
      await page.locator('[data-relic="prototype"]').click()
    }
    await expect(page.locator('[data-relic="prototype"]')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.sd-relic-slot')).toContainText('所持 1 / 17')
    if (first) await page.screenshot({ path: info.outputPath('boss-loot.png') })
    await facilities.getByRole('button', { name: '艦隊編成' }).click()
    await expect(page.locator('.dock-transition')).toHaveCount(0)
    await expect(page.getByRole('dialog', { name: '艦隊編成', exact: true })).toContainText('試製二段徹甲弾を搭載中')
    await expect(page.getByRole('heading', { name: '回収部品・試作開発' })).toHaveCount(0)
    const enemyIndex = page.getByText('撃沈した敵艦', { exact: false })
    await enemyIndex.click()
    await expect(page.getByText('潜水空母（第54海域〜）')).toBeVisible()
    await enemyIndex.click()
    await page.getByText('実戦に持ち込んだ兵装', { exact: false }).click()
    await page.getByRole('combobox', { name: '兵装の記録' }).selectOption('used')
    await expect(page.locator('.sd-codex p')).toHaveCount(1)
    await expect(page.locator('.sd-codex p')).toContainText('10cm 30口径砲')
    await page.keyboard.press('Escape')
    await expect(page.locator('[data-panel="fleet"]')).toBeFocused()
  }
})

test('a cleared 30-area save can sail the return route without losing its lap', async ({ page }, info) => {
  await page.addInitScript(() => {
    localStorage.setItem('battleship-campaign-v1', JSON.stringify({
      stage: 1, unlocked: 30, laps: 1, owned: ['flagship-control'], escorts: ['guard'],
    }))
  })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.locator('[data-panel="sea"]').click()
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  const sea = page.getByRole('combobox', { name: '出撃海域' })
  await expect(sea.locator('option')).toHaveCount(31)
  await sea.selectOption('31')
  const route = page.getByRole('combobox', { name: '進入経路' })
  await route.selectOption('flank')
  await expect(page.locator('#sd-approach-info')).toContainText('敵艦火力 80% ／ 勝利基本報酬 85%')
  await route.selectOption('direct')
  await expect(page.locator('#sd-approach-info')).toContainText('敵艦火力 120% ／ 勝利基本報酬 115%')
  await page.screenshot({ path: info.outputPath('route.png') })
  await expect(page.getByRole('dialog', { name: '作戦海図', exact: true })).toContainText('必須')
  await expect(page.getByRole('dialog', { name: '作戦海図', exact: true })).toContainText('特別功績')
  await page.getByRole('combobox', { name: '作戦難度' }).selectOption('solo')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  await expect(page.locator('[data-panel="sea"]')).toBeHidden()
  await page.screenshot({ path: info.outputPath('return.png') })
  await page.keyboard.press('Space')
  const bridge = page.getByRole('group', { name: '艦橋指令' })
  // In solo mode the fixed skill controls are visible while their escort bar has no layout box.
  await expect(bridge.getByRole('button', { name: /応急/ })).toBeVisible({ timeout: 10000 })
  await expect(bridge.getByRole('button', { name: /煙幕/ })).toBeVisible()
  await expect(bridge.getByRole('button', { name: /僚艦/ })).toHaveCount(0)
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('battleship-campaign-v1')!))
  expect(saved).toMatchObject({ stage: 31, unlocked: 31, laps: 1, approach: 'direct', escorts: ['guard'] })
})

test('the late campaign offers a defensive refit and shows the route reward', async ({ page }, info) => {
  await page.addInitScript(() => {
    localStorage.setItem('battleship-campaign-v1', JSON.stringify({
      stage: 50, unlocked: 50, approach: 'flank', owned: ['flagship-control', 'storm-radar'], equipped: 'storm-radar',
    }))
  })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.locator('[data-panel="sea"]').click()
  const advice = page.locator('#sd-approach-info')
  await expect(advice).toContainText('勝利基本報酬 85%')
  await expect(advice).toContainText('旗艦の火器管制装置')
  await page.screenshot({ path: info.outputPath('refit.png') })
})
