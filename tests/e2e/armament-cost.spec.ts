import { skipOpening, openPartShortcuts } from './designer-helpers'
import { expect, test, type Page } from '@playwright/test'
import { starterGun } from '../../src/game/data/weapon-catalog'

const campaignKey = 'battleship-campaign-v1'

function credits(page: Page) {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}').credits, campaignKey)
}

async function enterDesigner(page: Page) {
  await page.keyboard.press('Enter')
  await page.locator('[data-panel="design"]').click()
  await expect(page.locator('.sd-root--design')).toBeVisible()
}

async function saveExtraGun(page: Page, funds: number) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(({ key, funds }) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify({ credits: funds }))
  }, { key: campaignKey, funds })
  await page.goto('/')
  await enterDesigner(page)
  const weapons = page.locator('button.sd-hlg-component--weapon')
  await expect(weapons).toHaveCount(10)
  await openPartShortcuts(page)
  await page.getByRole('button', { name: '主砲を1基追加' }).click()
  await expect(weapons).toHaveCount(11)
  await page.getByRole('button', { name: '設計図管理', exact: true }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByText(/保存枠 1 に .*を保存しました/)).toBeVisible()
  expect(await credits(page)).toBe(funds)
}

test('a saved extra gun cannot deploy with zero credits', async ({ page }) => {
  await saveExtraGun(page, 0)
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  const purchase = page.getByRole('dialog', { name: '兵装購入の確認' })
  await expect(purchase.getByRole('alert')).toContainText('資金不足')
  await expect(purchase.getByRole('button', { name: '購入して出撃' })).toHaveCount(0)
  await expect(page.locator('.sd-root--design')).toBeVisible()
  expect(await credits(page)).toBe(0)
})

test('only the extra gun is charged on confirmation and it remains owned after reload', async ({ page }) => {
  const funds = starterGun.cost + 17
  await saveExtraGun(page, funds)
  const deploy = page.getByRole('button', { name: '出撃', exact: true })
  await deploy.click()
  const purchase = page.getByRole('dialog', { name: '兵装購入の確認' })
  await expect(purchase.getByRole('listitem')).toHaveCount(1)
  await expect(purchase.getByRole('listitem')).toContainText(`${starterGun.name} × 1`)
  await expect(purchase.getByRole('listitem')).toContainText(starterGun.cost.toLocaleString('ja-JP'))
  expect(await credits(page)).toBe(funds)
  await purchase.getByRole('button', { name: '購入して出撃' }).click()
  await skipOpening(page)
  await expect(page.locator('.sd-root')).toHaveCount(0)
  expect(await credits(page)).toBe(17)

  await page.reload()
  await enterDesigner(page)
  await expect(page.locator('button.sd-hlg-component--weapon')).toHaveCount(11)
  await deploy.click()
  await skipOpening(page)
  await expect(page.locator('.sd-root')).toHaveCount(0)
  expect(await credits(page)).toBe(17)
})
