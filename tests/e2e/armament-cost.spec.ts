import { skipOpening, openPartShortcuts } from './designer-helpers'
import { expect, test, type Page } from '@playwright/test'
import { starterGun, starterGunPart } from '../../src/game/data/weapon-catalog'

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

test('bare hull shows the three-tube price for manual torpedo placement', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await enterDesigner(page)
  await page.getByRole('button', { name: '一括操作' }).click()
  await page.getByRole('button', { name: '全装備を外す' }).click()
  await openPartShortcuts(page)
  await expect(page.getByRole('button', { name: '魚雷を配置', exact: true })).toContainText('単価 400')
})

test('a saved extra gun cannot deploy with zero credits', async ({ page }) => {
  await saveExtraGun(page, 0)
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  const purchase = page.getByRole('dialog', { name: '兵装購入の確認' })
  await expect(purchase.getByRole('alert')).toContainText('資金不足')
  await expect(purchase.getByRole('button', { name: '購入して出撃' })).toHaveCount(0)
  await expect(page.locator('.sd-root--design')).toBeVisible()
  expect(await credits(page)).toBe(0)
})

test('the stockroom sells only the spare gun and retains the fitted gun after reload', async ({ page }) => {
  const funds = starterGun.cost * 2
  await saveExtraGun(page, funds)
  const open = page.getByRole('button', { name: '装備倉庫', exact: true })
  const warehouse = page.getByRole('dialog', { name: '装備倉庫' })
  const gun = warehouse.locator(`[data-stock-id="${starterGunPart}"]`)
  const buy = gun.getByRole('button', { name: '1個購入' })
  const sell = gun.getByRole('button', { name: '1個売却' })
  const balance = () => page.evaluate(({ key, id }) => {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}')
    return { credits: saved.credits, owned: saved.armaments?.[id] }
  }, { key: campaignKey, id: starterGunPart })

  await open.click()
  await buy.click()
  expect(await balance()).toEqual({ credits: starterGun.cost, owned: 1 })
  await expect(sell).toBeDisabled()
  await buy.click()
  await expect(buy).toBeDisabled()
  await sell.click()
  expect(await balance()).toEqual({ credits: 0, owned: 2 })
  await warehouse.getByRole('button', { name: '売却を確定' }).click()
  const remaining = { credits: Math.floor(starterGun.cost / 2), owned: 1 }
  expect(await balance()).toEqual(remaining)
  await expect(sell).toBeDisabled()
  await warehouse.getByRole('button', { name: '閉じる' }).click()

  await page.reload()
  await enterDesigner(page)
  await expect(page.locator('button.sd-hlg-component--weapon')).toHaveCount(11)
  await open.click()
  await expect(sell).toBeDisabled()
  expect(await balance()).toEqual(remaining)
})

test('a spare bought from the catalog stays in stock if sale persistence fails', async ({ page }) => {
  await page.addInitScript(({ key, credits }) => {
    localStorage.setItem(key, JSON.stringify({ credits }))
  }, { key: campaignKey, credits: starterGun.cost })
  await page.goto('/')
  await enterDesigner(page)
  await page.getByRole('button', { name: '装備倉庫' }).click()
  const warehouse = page.getByRole('dialog', { name: '装備倉庫' })
  await warehouse.getByRole('button', { name: '購入一覧' }).click()
  await warehouse.getByRole('searchbox').fill(starterGun.name)
  const gun = warehouse.locator(`[data-stock-id="${starterGunPart}"]`)
  await gun.getByRole('button', { name: '1個購入' }).click()
  await warehouse.getByRole('button', { name: '在庫・不足分' }).click()
  await expect(gun).toContainText('予備 1')
  await page.evaluate(key => {
    const write = Storage.prototype.setItem
    Storage.prototype.setItem = function (name, value) {
      if (name === key) throw new DOMException('Storage full', 'QuotaExceededError')
      write.call(this, name, value)
    }
  }, campaignKey)
  await gun.getByRole('button', { name: '1個売却' }).click()
  await warehouse.getByRole('button', { name: '売却を確定' }).click()
  await expect(warehouse.getByRole('status')).toContainText('取引できませんでした')
  await expect(gun).toContainText('予備 1')
  await expect(warehouse).toContainText('資金 0')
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
