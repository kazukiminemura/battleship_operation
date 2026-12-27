import { skipOpening } from './designer-helpers'
import { expect, test } from '@playwright/test'

test('manual fire shows the combat shell speed and returns to a green sight after reload', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => {
    const draw = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (text.includes('m/s · 着弾約')) this.canvas.dataset.flight = text
      if (text === '装填完了' || /^装填 \d+%$/.test(text)) {
        this.canvas.dataset.sight = text + ' ' + this.fillStyle
      }
      return draw.call(this, text, x, y, maxWidth)
    }
  })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await skipOpening(page)
  await expect(page.locator('.home-port')).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(page.locator('.bridge-skills')).toBeVisible({ timeout: 12000 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const canvas = page.locator('#game-canvas')
  await page.keyboard.press('1')
  await canvas.evaluate(node => node.removeAttribute('data-flight'))
  await page.mouse.move(715, 375)
  await expect(canvas).toHaveAttribute('data-sight', '装填完了 #4aff99')
  await expect(canvas).toHaveAttribute('data-flight', /^1300 m\/s · 着弾約\d+\.\d{2}秒$/)
  await expect(canvas).toHaveCSS('cursor', 'none')
  await page.mouse.down()
  await expect(canvas).toHaveAttribute('data-sight', /^装填 \d+% #ff938a$/)
  await page.mouse.up()
  await expect(canvas).toHaveAttribute('data-sight', '装填完了 #4aff99')
  await page.mouse.move(150, 80)
  await expect(canvas).not.toHaveCSS('cursor', 'none')
})
