import { expect, test } from '@playwright/test'

test('title reset requires confirmation and clears only game saves', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const reset = page.getByRole('button', { name: 'ゲームデータ初期化' })
  const dialog = page.getByRole('dialog')
  const saved = {
    'battleship-campaign-v1': '{"stage":3,"unlocked":3,"credits":500}',
    'battleship.audio-settings.v1': '{"muted":true}',
    'battleship-freeform-designer-v1': '1',
    'battleship-freeform-designer-v1:slot-2': '2',
    'battleship-freeform-designer-v1:slot-3': '3',
    'battleship-freeform-designer-v1:slot-4': '4',
    'battleship-freeform-designer-legacy-v1': 'legacy',
    'battleship-hlg-designer-v1': 'old',
    'battleship-designer-v1': 'original',
    'battleship-unrelated': 'keep',
  }
  await page.evaluate(data => Object.assign(localStorage, data), saved)
  await page.reload()
  await expect(reset).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('title.png') })
  await reset.press('Enter')
  await expect(dialog.getByRole('button', { name: 'キャンセル' })).toBeFocused()
  await page.screenshot({ path: testInfo.outputPath('confirm.png') })
  await page.keyboard.press('Enter')
  await expect(dialog).toBeHidden()
  await reset.click()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(saved)
  await reset.click()
  await Promise.all([
    page.waitForEvent('load'),
    dialog.getByRole('button', { name: '初期化する' }).click(),
  ])
  await expect(reset).toBeVisible()
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({ 'battleship-unrelated': 'keep' })
  await page.keyboard.press('Space')
  await expect(page.locator('#designer-root')).toBeVisible()
  await expect(reset).toBeHidden()
})

test('storage failure keeps the dialog open and allows cancellation', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    Storage.prototype.removeItem = () => { throw new DOMException('Storage blocked', 'SecurityError') }
  })
  const reset = page.getByRole('button', { name: 'ゲームデータ初期化' })
  await reset.click()
  await page.getByRole('button', { name: '初期化する' }).click()
  await expect(page.getByRole('alert')).toContainText('初期化を完了できませんでした')
  await page.getByRole('button', { name: 'キャンセル' }).click()
  await reset.click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('alert')).toBeHidden()
})
