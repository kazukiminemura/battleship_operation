import { expect, test } from '@playwright/test'

test('ミサイル艇を選択し、海図から戻っても固定武装のまま出撃できる', async ({ page }) => {
  const hud = page.waitForResponse(response => new URL(response.url()).pathname === '/src/game/ui/hud.ts')
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.locator('.sd-design-menu summary').click()
  await page.getByRole('button', { name: '艦種選択画面へ' }).click()
  await page.getByRole('button', { name: /ミサイル艇 疾風 07/ }).click()
  await expect(page.locator('#ship-designer-3d canvas')).toBeVisible()
  await expect(page.locator('.sd-hayate')).toContainText('全長 49 m')
  await expect(page.locator('.sd-hayate footer')).toContainText('対艦ミサイル')
  await page.getByRole('button', { name: '設計に戻る' }).click()
  await expect(page.getByLabel('艦船選択')).toHaveValue('hull.destroyer.basic')
  await page.locator('.sd-design-menu summary').click()
  await page.getByRole('button', { name: /ミサイル艇 疾風 07/ }).click()
  const deploy = page.getByRole('button', { name: '出撃', exact: true })
  await deploy.click()
  await expect(page.locator('.sd-root')).toHaveCount(0)
  await page.keyboard.press('m')
  await page.keyboard.press('b')
  await expect(page.locator('.sd-hayate')).toBeVisible()
  await page.evaluate(async url => {
    const { HUD } = await import(url)
    const render = HUD.prototype.render
    HUD.prototype.render = function (state, ...args) {
      const player = state.entities.get('ship.player')
      document.body.dataset.playerHull = player.templateId
      document.body.dataset.battery = player.weapons.map(weapon => weapon.type).join(',')
      return render.call(this, state, ...args)
    }
  }, (await hud).url())
  await deploy.click()
  await expect(page.locator('.sd-root')).toHaveCount(0)
  await page.keyboard.press('Space')
  await expect(page.locator('body')).toHaveAttribute('data-player-hull', 'hull.hayate.07')
  await expect(page.locator('body')).toHaveAttribute('data-battery', 'gun,missile,secondary')
})
