import { skipOpening, openPartShortcuts } from './designer-helpers'
import { expect, test } from '@playwright/test'
import { starterGun } from '../../src/game/data/weapon-catalog'

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(credits => localStorage.setItem('battleship-campaign-v1', JSON.stringify({ credits })), starterGun.cost)
  await page.goto('/')
  await page.keyboard.press('Enter')
  await expect(page.locator('.home-port')).toBeVisible()
})

for (const [panel, width, height] of [
  ['fleet', 1280, 720], ['tech', 375, 812], ['sea', 844, 390],
] as const) {
  test(`depart directly from ${panel} at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height })
    await page.locator(`[data-panel="${panel}"]`).click()
    const deploy = page.getByRole('button', { name: '出撃', exact: true })
    await expect(deploy).toBeInViewport()
    await page.screenshot({ path: info.outputPath(`${panel}.png`) })
    await deploy.click()
    await skipOpening(page)
    await expect(page.locator('.sd-root')).toHaveCount(0)
    await expect(page.locator('.dock-transition')).toHaveCount(0)
  })
}

test('a station uses the same purchase confirmation and returns to the original panel on cancel', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('艦船設計局').click()
  await openPartShortcuts(page)
  await button('主砲を1基追加').click()
  await button('技術開発').click()
  await button('出撃').click()
  await expect(page.getByRole('dialog', { name: '兵装購入の確認' })).toBeVisible()
  await button('キャンセル').click()
  await expect(page.locator('.sd-campaign-tech')).toBeVisible()
  await expect(page.locator('.sd-campaign-summary strong')).toHaveText(starterGun.cost.toLocaleString('ja-JP'))
  await button('出撃').click()
  await button('購入して出撃').click()
  await skipOpening(page)
  await expect(page.locator('.sd-root')).toHaveCount(0)
})

test('a station sends a broken design to the workshop for repair', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('艦船設計局').click()
  await button('一括操作').click()
  await button('全装備を外す').click()
  await button('艦隊編成').click()
  await button('要修正').click()
  await expect(page.locator('.sd-root--design')).toBeVisible()
  await expect(page.locator('.sd-btn-deploy')).toHaveAttribute('data-ready', 'false')
})

test('Space deploys from the active station heading', async ({ page }) => {
  await page.locator('[data-panel="sea"]').click()
  await expect(page.locator('#sd-station-title')).toBeFocused()
  await page.keyboard.press('Space')
  await skipOpening(page)
  await expect(page.locator('.sd-root')).toHaveCount(0)
})
