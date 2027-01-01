import { expect, test } from '@playwright/test'

test.use({ isMobile: true, hasTouch: true })

for (const [width, height] of [[390, 844], [844, 390]] as const) {
  test('touch sortie, helm, zoom and pause at ' + width, async ({ page }) => {
    const withRadar = width === 844
    await page.setViewportSize({ width, height })
    // Watch labels actually drawn by the canvas HUD without exposing app state.
    await page.addInitScript(() => {
      const draw = CanvasRenderingContext2D.prototype.fillText
      CanvasRenderingContext2D.prototype.fillText = function (label, x, y, maxWidth) {
        if (this.canvas.id === 'game-canvas') {
          if (label === 'スタート' || label === '出撃' || label === '一時停止' || label === '再開') this.canvas.dataset.action = label
          if (label === '未選択' || label === '手動中') this.canvas.dataset.selection = label
          if (label === '自動' || label === '手動') this.canvas.dataset.helm = label
          if (label === '◀ 左舵' || label === '◀ 旋回中') this.canvas.dataset.left = label
          if (label === '戦闘ガイド' || label === '閉じる') this.canvas.dataset.guide = label
          if (label.startsWith('◎ 進入終点')) this.canvas.dataset.entry = label
          if (label.startsWith('最寄りの敵艦')) this.canvas.dataset.enemy = label
          if (label === '索敵へ ›' || label === '全図へ ›' || label === 'MAP') this.canvas.dataset.map = label
        }
        draw.call(this, label, x, y, maxWidth)
      }
    })
    await page.goto('/')
    const canvas = page.locator('#game-canvas')
    const tap = (x: number, y: number) => page.touchscreen.tap(x, y)
    const zoom = page.locator('#combat-zoom')
    await expect(canvas).toHaveAttribute('data-action', 'スタート')
    await tap(width / 2, height * .67)
    await expect(page.locator('.home-port')).toBeVisible()
    await page.getByRole('button', { name: '艦船設計', exact: true }).tap()
    await expect(page.locator('.sd-root--design')).toBeVisible()
    for (const slot of withRadar ? [] : ['補助兵装スロット2 電波探信儀I', '補助兵装スロット1 音波探信儀I']) {
      await page.getByRole('button', { name: slot, exact: true }).tap()
      await page.getByRole('dialog').getByText('1基外す').tap()
    }
    await page.getByRole('button', { name: '出撃', exact: true }).tap()
    await page.locator('dialog[data-campaign-movie="1"]').getByRole('button', { name: 'スキップ' }).tap()
    await expect(page.locator('.dock-transition')).toHaveCount(0)
    await expect(canvas).toHaveAttribute('data-action', '出撃')
    await tap(width * .78, height - 48)
    await expect(zoom).toBeVisible({ timeout: 12000 })
    await expect(canvas).toHaveAttribute('data-helm', '自動')
    await expect(canvas).toHaveAttribute('data-selection', '未選択')
    const pitch = (width - 6) / (width < 620 ? 5 : 10)
    const selectX = 5 + (width < 620 ? 1.5 : 6.5) * pitch
    const helmY = height - (width < 620 ? 78 : 28)
    const autoX = 5 + 4.5 * pitch
    await tap(selectX - pitch, height - 28)
    await expect(canvas).toHaveAttribute('data-selection', '手動中')
    await tap(selectX + pitch, height - 28)
    await expect(canvas).toHaveAttribute('data-selection', '未選択')
    await tap(selectX, height - 28)
    await expect(canvas).toHaveAttribute('data-selection', '手動中')
    await tap(selectX + pitch, height - 28)
    await expect(canvas).toHaveAttribute('data-selection', '未選択')
    const session = await page.context().newCDPSession(page)
    await page.screenshot({ path: test.info().outputPath('helm.png') })
    const seaY = height < 500 ? height - 125 : height / 2
    const fingers = (span: number) => [-1, 1].map(sign => ({ x: width / 2 + sign * span, y: seaY }))
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(width * .3) })
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(width * .4) })
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(page.locator('#zoom-reset')).not.toHaveText('1.00×')
    await page.locator('#zoom-reset').tap()
    await expect(canvas).toHaveAttribute('data-helm', '自動')
    for (const x of [width * .1, width * .9]) {
      await tap(x, seaY)
      await expect(canvas).toHaveAttribute('data-helm', '手動')
      await tap(autoX, helmY)
      await expect(canvas).toHaveAttribute('data-helm', '自動')
    }
    if (height < 500) {
      await tap(width - 107, 26)
      await expect(canvas).toHaveAttribute('data-guide', '閉じる')
      await tap(196, 184)
      await expect(canvas).toHaveAttribute('data-guide', '戦闘ガイド')
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 40, y: seaY }] })
    await expect(canvas).toHaveAttribute('data-left', '◀ 旋回中')
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(canvas).toHaveAttribute('data-left', '◀ 左舵')
    await tap(autoX, helmY)
    await expect(canvas).toHaveAttribute('data-helm', '自動')
    await tap(40, helmY)
    await expect(canvas).toHaveAttribute('data-helm', '手動')
    await expect(canvas).toHaveAttribute('data-entry', /[→↘↓↙←↖↑↗].*m$/)
    await expect(canvas).not.toHaveAttribute('data-enemy', /./)
    await expect(canvas).toHaveAttribute('data-map', withRadar ? '全図へ ›' : 'MAP')
    await tap(width - 50, 104)
    await expect(canvas).toHaveAttribute('data-map', withRadar ? '索敵へ ›' : 'MAP')
    await page.getByRole('button', { name: '戦場を拡大' }).tap()
    await expect(page.locator('#zoom-reset')).toHaveText('1.10×')
    const speed = page.locator('#combat-speed')
    await speed.tap()
    await expect(speed).toContainText('4×')
    await tap(width - 30, 26)
    await expect(canvas).toHaveAttribute('data-action', '再開')
    await expect(zoom).toBeHidden()
    await expect(speed).toBeHidden()
    await tap(width * .39, height / 2 + 55)
    await expect(zoom).toBeVisible()
    await expect(speed).toContainText('4×')
  })
}
