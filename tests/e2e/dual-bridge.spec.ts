import { expect, test } from '@playwright/test'
import { openDesigner, openPartShortcuts, selectHull } from './designer-helpers'

test.use({ contextOptions: { reducedMotion: 'reduce' } })

test('refit a battleship bridge and add the aft bridge without removing the main one', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('battleship-campaign-v1', JSON.stringify({
      shipClass: 'battleship', equipment: ['part.bridge.bb.front.jp', 'part.bridge.bb.rear.jp'],
    }))
  })
  await openDesigner(page)
  await selectHull(page, 'hull.battleship.basic')
  await openPartShortcuts(page)
  const installed = page.locator('button.sd-hlg-component--bridge')
  await expect(installed).toHaveAccessibleName(/^戦艦艦橋/)
  const galleries = page.locator('.sd-hull-plan-outline path[data-battery]')
  await expect(galleries).toHaveCount(2)
  await installed.click()
  const change = page.getByRole('combobox', { name: '艦橋の換装' })
  await change.selectOption({ label: '大型艦橋' })
  await expect(installed).toHaveAccessibleName(/^大型艦橋/)
  await change.selectOption('part.bridge.bb.front.jp')
  await expect(installed).toHaveAccessibleName(/^戦艦前艦橋/)
  await page.getByRole('button', { name: /戦艦後艦橋.*（日）を1基追加/ }).click()
  await expect(installed).toHaveCount(2)
  await expect(galleries).toHaveCount(1)
  await page.getByRole('button', { name: /戦艦後艦橋.*（日）を1基追加/ }).click()
  await expect(page.locator('.sd-quick-info')).toContainText('後艦橋は1基まで')
  await page.getByRole('button', { name: '大型艦橋を配置', exact: true }).click()
  await expect(page.locator('.sd-placing')).toContainText('前艦橋は1基まで')
  await expect(page.locator('.sd-hlg-cell--valid')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(installed).toHaveCount(2)
  await expect(page.locator('.sd-btn-deploy')).toBeEnabled()
})
