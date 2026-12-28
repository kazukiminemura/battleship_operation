import { expect, test } from '@playwright/test'
import { openPort } from './designer-helpers'

test.use({ contextOptions: { reducedMotion: 'reduce' } })

test('buy one battleship, block a second purchase and reuse the reserve after reload', async ({ page }) => {
  const key = 'battleship-campaign-v1'
  await page.addInitScript(k => {
    if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({ credits: 3000 }))
  }, key)
  const saved = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)!), key)
  const fleet = page.locator('[data-panel="fleet"]')
  const battleship = page.locator('[data-escort="battleship"]')
  const station = page.locator('[data-station="6"]')

  await openPort(page)
  await fleet.click()
  await station.click()
  await page.evaluate(() => {
    const save = Storage.prototype.setItem
    Storage.prototype.setItem = function (name, value) {
      if (name === 'battleship-campaign-v1') {
        Storage.prototype.setItem = save
        throw new DOMException('Storage full', 'QuotaExceededError')
      }
      save.call(this, name, value)
    }
  })
  await battleship.click()
  await expect(page.locator('.sd-campaign [role="alert"]')).toBeVisible()
  await expect(station).toContainText('空き')
  await expect(battleship).toBeEnabled()
  await station.click()
  await battleship.click()
  await expect(station).toContainText('戦艦')
  await expect(battleship).toBeDisabled()
  expect(await saved()).toMatchObject({ credits: 600, escorts: [null, null, null, null, null, null, 'battleship'] })

  await station.click()
  await page.getByRole('button', { name: '外す', exact: true }).click()
  await expect(station).toContainText('空き')
  expect(await saved()).toMatchObject({ credits: 600, escorts: [] })

  await openPort(page)
  await fleet.click()
  await expect(battleship).toBeEnabled()
  await battleship.click()
  await expect(page.locator('[data-station="0"]')).toContainText('戦艦')
  await expect(battleship).toBeDisabled()
  expect(await saved()).toMatchObject({ credits: 600, escorts: ['battleship'] })
})
