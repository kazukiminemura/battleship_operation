import { test, expect } from '@playwright/test'
import { openPort, returnToPort, openDesigner, openFundedDesigner, openBattleshipWithGallery } from './designer-helpers'

test('initialise restores only the current hull and supports undo in both design modes', async ({ page }, testInfo) => {
  await openDesigner(page, 'cruiser')
  const picker = page.getByLabel('艦船選択')
  await picker.selectOption('hull.cruiser.player')
  const reset = page.getByRole('button', { name: '初期化', exact: true })
  await page.getByRole('button', { name: '手動設計' }).click()
  await page.getByRole('button', { name: '機関設計' }).click()
  const turbine = page.locator('button.sd-hlg-component--turbine')
  await turbine.click()
  await page.locator('.sd-selection-delete').click()
  await expect(turbine).toHaveCount(0)
  await page.getByRole('button', { name: '一括操作' }).click()
  await reset.click()
  await expect(turbine).toBeVisible()
  await expect(picker).toHaveValue('hull.cruiser.player')
  await page.getByRole('button', { name: /取り消し/ }).click()
  await expect(turbine).toHaveCount(0)
  await page.getByRole('button', { name: 'かんたん設計', exact: true }).click()
  const ready = page.locator('.sd-quick-ready')
  await expect(ready).toContainText('主機がありません')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: '一括操作' }).click()
  await expect(reset).toBeInViewport()
  await reset.click()
  await expect(ready).toHaveAttribute('data-ready', 'true')
  await page.screenshot({ path: testInfo.outputPath('initialise.png') })
  await page.getByRole('button', { name: /取り消し/ }).click()
  await expect(ready).toContainText('主機がありません')
})

test('remove all equipment leaves a bare hull and supports undo and automatic refit', async ({ page }, testInfo) => {
  await openFundedDesigner(page)
  const clear = page.getByRole('button', { name: '全装備を外す' })
  const deck = page.locator('button.sd-hlg-component')
  const installed = await deck.count()
  expect(installed).toBeGreaterThan(0)
  await page.getByRole('button', { name: '手動設計' }).click()
  await page.locator('#sd-tab-armor').click()
  const belt = page.getByLabel('舷側防御')
  await belt.selectOption('10cm')
  await page.getByRole('button', { name: '一括操作' }).click()
  await clear.click()
  await expect(belt).toHaveValue('none')
  await expect(deck).toHaveCount(0)
  await page.getByRole('button', { name: '一括操作' }).click()
  await expect(clear).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(page.locator('.sd-btn-deploy')).toHaveText('要修正')
  await page.getByRole('button', { name: '取り消し' }).click()
  await expect(belt).toHaveValue('10cm')
  await expect(deck).toHaveCount(installed)
  await page.getByRole('button', { name: 'やり直し' }).click()
  await page.getByRole('button', { name: '機関設計' }).click()
  await expect(deck).toHaveCount(0)
  await page.getByRole('button', { name: 'かんたん設計', exact: true }).click()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: '一括操作' }).click()
  await expect(clear).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(page.locator('.sd-design-status button')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '標準配置に戻す' })).toHaveCount(0)
  await expect(page.locator('.sd-quick-capacity b').last()).toHaveText('0.0 kt')
  await expect(page.getByRole('button', { name: 'やり直し' })).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: testInfo.outputPath('bare-hull.png') })
  await page.getByRole('button', { name: 'おまかせ', exact: true }).click()
  await expect(page.locator('.sd-quick-ready')).toHaveAttribute('data-ready', 'true')
  await page.getByRole('button', { name: '一括操作' }).click()
  await clear.click()
  await expect(deck).toHaveCount(0)
  await page.getByRole('button', { name: '一括操作' }).click()
  await page.getByRole('button', { name: '初期化', exact: true }).click()
  await expect(deck).toHaveCount(installed)
})

test('deploy stays clickable while the audio panel is present', async ({ page }) => {
  await openDesigner(page)
  const picker = page.getByRole('combobox', { name: '艦船選択' })
  await expect(picker).toHaveValue('hull.destroyer.basic')
  await expect(picker.locator('option:enabled')).toHaveCount(1)
  await expect(picker.locator('option:disabled')).toHaveCount(2)
  await expect(page.locator('.sd-design-status')).toContainText('駆逐艦 原型')
  const deploy = page.getByRole('button', { name: '出撃', exact: true })
  await expect(deploy).toBeVisible()
  // Expanded panel is wider than the collapsed summary; neither may reach the button.
  await page.getByText('音設定', { exact: true }).click()
  await deploy.click()
  await expect(page.locator('.sd-root')).toHaveCount(0)
})

test('designer returns via the port to title without ship selection or missile boat shortcuts', async ({ page }) => {
  await openDesigner(page)
  const picker = page.getByLabel('艦船選択')
  await expect(picker).toHaveValue('hull.destroyer.basic')
  await expect(picker.locator('option:enabled')).toHaveText(['駆逐艦 原型'])
  const toolbar = page.getByRole('navigation', { name: '設計モード' })
  await expect(toolbar).not.toContainText('艦種選択')
  await expect(toolbar).not.toContainText('ミサイル艇')
  const actions = toolbar.getByRole('button')
  await expect(actions).toHaveText(['かんたん設計', '手動設計', /取り消し/, /やり直し/, '一括操作'])
  for (const button of await actions.all()) await expect(button).toBeInViewport({ ratio: 1 })
  await returnToPort(page)
  await page.getByRole('button', { name: 'タイトルへ' }).click()
  await expect(page.locator('.sd-root')).toHaveCount(0)
})

test('inspect mounted ranges and return to the same design before sortie', async ({ page }) => {
  await page.addInitScript(() => {
    const draw = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (text.startsWith('射程  ')) this.canvas.dataset.chartRange = text
      return draw.call(this, text, x, y, maxWidth)
    }
  })
  await openDesigner(page)
  const deploy = page.getByRole('button', { name: '出撃', exact: true })
  await deploy.click()
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  const canvas = page.locator('#game-canvas')
  await page.keyboard.press('m')
  await expect(canvas).toHaveAttribute('data-chart-range', /km/)
  const first = await canvas.getAttribute('data-chart-range')
  await page.keyboard.press('r')
  await expect(canvas).not.toHaveAttribute('data-chart-range', first!)
  await page.keyboard.press('b')
  await expect(page.locator('.sd-design-status')).toContainText('駆逐艦 原型')
  await deploy.click()
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  await page.keyboard.press('m')
  await expect(canvas).toHaveAttribute('data-chart-range', first!)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Space')
  await expect(page.getByRole('group', { name: '戦場ズーム' })).toBeVisible()
})

test('a cleared ten-stage save unlocks the first coastal mission only', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({
    stage: 1, unlocked: 10, laps: 1, owned: ['core'], bestScores: Array(10).fill(100),
  })))
  await openPort(page)
  await page.locator('[data-panel="sea"]').click()
  const area = page.getByRole('combobox', { name: '出撃海域' })
  await expect(area.locator('optgroup')).toHaveCount(2)
  await expect(area.locator('option')).toHaveCount(11)
  await area.selectOption('11')
  await returnToPort(page)
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  await page.keyboard.press('Space')
  await expect(page.getByRole('group', { name: '戦場ズーム' })).toBeVisible()
})

test('a saved three-ship escort joins the stage 20 battle against the carrier', async ({ page }) => {
  test.setTimeout(90000)
  // Keep the full transit and all combat ticks, rendering once per simulated second.
  await page.route('**/src/game/simulation/ticker.ts*', async route => {
    const response = await route.fetch()
    const body = (await response.text()).replace('this.accumulator += delta', 'this.accumulator += 1')
    await route.fulfill({ response, body })
  })
  await page.addInitScript(() => {
    if (!localStorage.getItem('battleship-campaign-v1')) {
      localStorage.setItem('battleship-campaign-v1', JSON.stringify({ stage: 20, unlocked: 20 }))
    }
    const draw = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (label, x, y, maxWidth) {
      if (String(label).startsWith('超兵器「')) this.canvas.dataset.boss = label
      if (String(label).startsWith('護衛1 ')) this.canvas.dataset.fleet = label
      draw.call(this, label, x, y, maxWidth)
    }
  })
  await openPort(page)
  await page.locator('[data-panel="fleet"]').click()
  for (const role of ['guard', 'aa', 'torpedo']) await page.locator('[data-escort="' + role + '"]').click()
  await expect(page.locator('[data-escort="guard"]')).toBeDisabled()
  await openPort(page)
  await expect(page.locator('[data-panel="fleet"]')).toContainText(/3\s*\/\s*3/)
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  await page.keyboard.press('Space')
  const canvas = page.locator('#game-canvas')
  await expect(canvas).toHaveAttribute('data-fleet', /護衛1.*防空2.*雷撃3/, { timeout: 60000 })
  await expect(canvas).toHaveAttribute('data-boss', /天蓋/, { timeout: 15000 })
})

test('automatic AA has its own ammunition and reload display on both battle layouts', async ({ page }, testInfo) => {
  const hudModule = page.waitForResponse(r => new URL(r.url()).pathname === '/src/game/ui/hud.ts')
  await openBattleshipWithGallery(page)
  await page.evaluate(async url => {
    const { HUD } = await import(url)
    const render = HUD.prototype.render
    HUD.prototype.render = function (state, ...args) {
      const player = state.entities.get('ship.player')
      if (document.body.dataset.reload && player.gallery?.length) {
        // Freeze one reload in the HUD input only, leaving the simulation untouched.
        const gallery = player.gallery.slice()
        const i = gallery.findIndex(g => g.type === 'twin')
        gallery[i] = { ...gallery[i], spent: 2, ready: state.tick + 36 }
        state = { ...state, entities: new Map(state.entities).set(player.id, { ...player, gallery }) }
      }
      const labels: string[] = []
      const original = this.ctx.fillText
      this.ctx.fillText = function (value, ...coords) {
        labels.push(value)
        original.call(this, value, ...coords)
      }
      try {
        return render.call(this, state, ...args)
      } finally {
        this.ctx.fillText = original
        document.body.dataset.battleLabels = labels.join('|')
      }
    }
  }, (await hudModule).url())
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  await expect(page.locator('.sd-root')).toHaveCount(0)
  await page.keyboard.press('Space')
  const body = page.locator('body')
  await expect(body).toHaveAttribute('data-battle-labels', /自動対空.*高角砲.*残弾 6480.*装填済 12\/12基.*機銃.*残弾 54000.*装填済 20\/20基/)
  await body.evaluate(el => { el.dataset.reload = 'true' })
  await expect(body).toHaveAttribute('data-battle-labels', /残弾 6478.*装填済 11\/12基.*次まで 1.2秒/)
  await page.screenshot({ path: testInfo.outputPath('aa-desktop.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(body).toHaveAttribute('data-battle-labels', /兵装選択.*全砲自動.*自動対空.*残弾 6478.*装填済 11\/12基.*次まで 1\.2秒.*機銃/)
  await page.screenshot({ path: testInfo.outputPath('aa-compact.png') })
})
