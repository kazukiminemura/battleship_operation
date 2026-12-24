import { expect, test } from '@playwright/test'

test.use({ isMobile: true, hasTouch: true })

for (const [width, height] of [[390, 844], [844, 390]] as const) {
  test('touch sortie, helm, zoom and pause at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height })
    // Watch labels actually drawn by the canvas HUD without exposing app state.
    await page.addInitScript(() => {
      const draw = CanvasRenderingContext2D.prototype.fillText
      CanvasRenderingContext2D.prototype.fillText = function (label, x, y, maxWidth) {
        if (this.canvas.id === 'game-canvas') {
          if (label === 'BATTLE START' || label === '出撃' || label === '一時停止' || label === '再開') this.canvas.dataset.action = label
          if (label === '自動' || label === '手動') {
            if (x < innerWidth * (innerWidth < 620 ? .2 : .55)) this.canvas.dataset.helm = label
          }
          if (label.startsWith('最寄りの敵艦')) this.canvas.dataset.enemy = label
          if (label === '索敵へ ›' || label === '全図へ ›') this.canvas.dataset.map = label
        }
        draw.call(this, label, x, y, maxWidth)
      }
    })
    await page.goto('/')
    const canvas = page.locator('#game-canvas')
    const tap = (x: number, y: number) => page.touchscreen.tap(x, y)
    const zoom = page.locator('#combat-zoom')
    await expect(canvas).toHaveAttribute('data-action', 'BATTLE START')
    await tap(width / 2, height * .67)
    await page.locator('.sd-ship-card').first().tap()
    await page.getByRole('button', { name: '出撃', exact: true }).tap()
    await expect(canvas).toHaveAttribute('data-action', '出撃')
    await tap(width * .78, height - 48)
    await expect(zoom).toBeVisible({ timeout: 12000 })
    await expect(canvas).toHaveAttribute('data-helm', '自動')
    await tap(40, height - (width < 620 ? 78 : 28))
    await expect(canvas).toHaveAttribute('data-helm', '手動')
    await expect(canvas).toHaveAttribute('data-enemy', /[→↘↓↙←↖↑↗].*m$/)
    await tap(width - 50, 104)
    await expect(canvas).toHaveAttribute('data-map', '索敵へ ›')
    await page.getByRole('button', { name: '戦場を拡大' }).tap()
    await expect(page.locator('#zoom-reset')).toHaveText('1.10×')
    await tap(width - 30, 26)
    await expect(canvas).toHaveAttribute('data-action', '再開')
    await expect(zoom).toBeHidden()
    await tap(width * .39, height / 2 + 55)
    await expect(zoom).toBeVisible()
  })
}
