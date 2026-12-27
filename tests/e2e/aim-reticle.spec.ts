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
  await page.evaluate(async () => {
    const { HUD } = await import('/src/game/ui/hud.ts')
    const render = HUD.prototype.render
    HUD.prototype.render = function (state, ...args) {
      const ship = state.entities.get('ship.player')
      if (ship?.kind === 'ship') {
        const guns = ship.traverse?.mounts.filter(t => t.slot === 0) ?? []
        if (guns.length && guns.every(t => Math.abs(t.yaw - t.home) > .1)) {
          document.body.dataset.trained = String(state.metrics.playerAmmoSpent)
        }
      }
      render.call(this, state, ...args)
    }
  })
  const speed = page.locator('#combat-speed')
  await expect(speed).toHaveText('▶▶ 2×')
  for (const rate of [4, 1, 2]) {
    await speed.click()
    await expect(speed).toHaveAccessibleName('ゲームスピード ' + rate + '倍')
  }
  await page.keyboard.press('1')
  await canvas.evaluate(node => node.removeAttribute('data-flight'))
  // Aim abeam, where both bow and stern mounts can bear.
  await page.mouse.move(1000, 375)
  await expect(page.locator('body')).toHaveAttribute('data-trained', '0')
  await page.screenshot({ path: test.info().outputPath('tracking.png') })
  await page.mouse.move(715, 375)
  await expect(canvas).toHaveAttribute('data-sight', '装填完了 #4aff99')
  await expect(canvas).toHaveAttribute('data-flight', /^720 m\/s · 着弾約\d+\.\d{2}秒$/)
  await expect(canvas).toHaveCSS('cursor', 'none')
  await page.mouse.down()
  await expect(canvas).toHaveAttribute('data-sight', /^装填 \d+% #ff938a$/)
  await page.mouse.up()
  await expect(canvas).toHaveAttribute('data-sight', '装填完了 #4aff99')
  await page.mouse.move(150, 80)
  await expect(canvas).not.toHaveCSS('cursor', 'none')
})
