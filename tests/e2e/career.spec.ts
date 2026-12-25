import { expect, test } from '@playwright/test'

test('choose night difficulty and develop, equip and retain prototype shells in the fleet archive', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('battleship-campaign-v1')) localStorage.setItem('battleship-campaign-v1', JSON.stringify({
      laps: 1, unlocked: 30, career: { scrap: 12, plans: 2, weapons: ['weapon.gun.127mm.twin'] },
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
    const mode = page.getByRole('combobox', { name: '作戦難度' })
    if (first) await mode.selectOption('night')
    await expect(mode).toHaveValue('night')
    if (first) {
      await page.getByRole('combobox', { name: '出撃海域' }).selectOption('5')
      await expect(page.getByRole('dialog')).toContainText('輸送船を30秒守る')
    }
    await page.keyboard.press('Escape')
    await page.locator('[data-panel="fleet"]').click()
    if (first) {
      await page.getByRole('button', { name: '試作する' }).click()
      await page.locator('[data-relic="prototype"]').click()
    }
    await expect(page.locator('[data-relic="prototype"]')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('dialog')).toContainText('部品 0　設計図 0')
    await page.getByText('実戦に持ち込んだ兵装', { exact: false }).click()
    await page.getByRole('combobox', { name: '兵装の記録' }).selectOption('used')
    await expect(page.locator('.sd-codex p')).toHaveCount(1)
    await expect(page.locator('.sd-codex p')).toContainText('12.7cm HE')
    await page.keyboard.press('Escape')
    await expect(page.locator('[data-panel="fleet"]')).toBeFocused()
  }
})
