import { accelerateBattle } from './battle-clock'
import { test, expect } from '@playwright/test'
import { skipOpening, openPort, returnToPort, openDesigner, openFundedDesigner, openBattleshipWithGallery, openHullPicker, selectHull } from './designer-helpers'

test('initialise restores only the current hull and supports undo in both design modes', async ({ page }, testInfo) => {
  await openDesigner(page, 'cruiser')
  const picker = page.getByLabel('艦船選択')
  await selectHull(page, 'hull.cruiser.player')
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
  await expect(picker).toHaveAttribute('value', 'hull.cruiser.player')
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

test('port offers ship design when the flagship cannot deploy', async ({ page }) => {
  await openDesigner(page)
  await page.getByRole('button', { name: '一括操作' }).click()
  await page.getByRole('button', { name: '全装備を外す' }).click()
  await returnToPort(page)
  await page.locator('.home-port footer').getByRole('button', { name: '艦船設計', exact: true }).click()
  await expect(page.locator('.sd-root--design')).toBeVisible()
  await expect(page.locator('.sd-btn-deploy')).toHaveText('要修正')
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
  await expect(page.locator('button.sd-hlg-component--turbine')).toBeVisible()
  await page.getByRole('button', { name: '兵装設計', exact: true }).click()
  await expect(deck).toHaveCount(installed)
})

/**
 * The floating audio settings panel is fixed to the top-right corner, where the
 * ship designer keeps its header actions. Regression: the panel used to cover
 * 艦種変更 / 出撃 so a mouse user could not sortie from the designer.
 */
test('deploy stays clickable while the audio panel is present', async ({ page }) => {
  await openDesigner(page)
  const picker = page.getByLabel('艦船選択')
  await expect(picker).toHaveAttribute('value', 'hull.destroyer.basic')
  const dialog = await openHullPicker(page)
  await expect(dialog.locator('[data-hull-id]:enabled')).toHaveCount(1)
  await expect(dialog.locator('[data-locked-class]:disabled')).toHaveCount(3)
  await page.keyboard.press('Escape')
  await expect(page.locator('.sd-ship-picker')).toContainText('駆逐艦 原型')
  const deploy = page.getByRole('button', { name: '出撃', exact: true })
  await expect(deploy).toBeVisible()
  // Expanded panel is wider than the collapsed summary; neither may reach the button.
  await page.getByText('音設定', { exact: true }).click()
  await deploy.click()
  await skipOpening(page)
  await expect(page.locator('.sd-root')).toHaveCount(0)
})

test('designer returns via the port to title without ship selection or missile boat shortcuts', async ({ page }) => {
  await openDesigner(page)
  const picker = page.getByLabel('艦船選択')
  await expect(picker).toHaveAttribute('value', 'hull.destroyer.basic')
  const dialog = await openHullPicker(page)
  await expect(dialog.locator('[data-hull-id]:enabled > strong')).toHaveText(['駆逐艦 原型'])
  await page.keyboard.press('Escape')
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
  await skipOpening(page)
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  const canvas = page.locator('#game-canvas')
  await page.keyboard.press('m')
  await expect(canvas).toHaveAttribute('data-chart-range', /km/)
  const first = await canvas.getAttribute('data-chart-range')
  await page.keyboard.press('r')
  await expect(canvas).not.toHaveAttribute('data-chart-range', first!)
  await page.keyboard.press('b')
  await expect(page.locator('.sd-ship-picker')).toContainText('駆逐艦 原型')
  await deploy.click()
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  await page.keyboard.press('m')
  await expect(canvas).toHaveAttribute('data-chart-range', first!)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Space')
  await expect(page.getByRole('group', { name: '戦場ズーム' })).toBeVisible()
})

test('sortie keeps the torpedoes in slot 2 after removing every gun from slot 1', async ({ page }) => {
  await page.addInitScript(() => {
    const draw = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (text.startsWith('[1] ')) this.canvas.dataset.slotOne = text
      if (text.startsWith('[2] ')) this.canvas.dataset.slotTwo = text
      if (text.includes('｜Space')) this.canvas.dataset.selection = text
      return draw.call(this, text, x, y, maxWidth)
    }
  })
  await openDesigner(page)
  await page.getByRole('button', { name: /^兵装スロット1 / }).click()
  await page.getByRole('button', { name: '全2基外す' }).click()
  await expect(page.getByRole('button', { name: '兵装スロット1 空', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /^兵装スロット2 53\.3cm/ })).toBeVisible()
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await skipOpening(page)
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  await page.keyboard.press('Space')
  const canvas = page.locator('#game-canvas')
  await expect(canvas).toHaveAttribute('data-slot-one', '[1] 空')
  await expect(canvas).toHaveAttribute('data-slot-two', '[2] 魚雷')
  await expect(page.locator('#combat-speed')).toBeVisible({ timeout: 12000 })
  await page.keyboard.press('2')
  await expect(canvas).toHaveAttribute('data-selection', /^手動 2｜/)
  await page.keyboard.press('1')
  await page.keyboard.press('Space')
  await expect(canvas).toHaveAttribute('data-selection', /^手動 3｜/)
})

test('combat announces the actual mission once after leaving the briefing', async ({ page }) => {
  const clips: string[] = []
  await page.exposeFunction('recordOrder', (name: string) => clips.push(name))
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      if (this.src.includes('combat-start.wav') || this.src.includes('/aivis-orders/')) {
        this.addEventListener('playing', () => Reflect.get(window, 'recordOrder')(this.src), { once: true })
        this.addEventListener('ended', () => Reflect.get(window, 'recordOrder')('ended'), { once: true })
      }
      return play.call(this)
    }
  })
  await openPort(page)
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await skipOpening(page)
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  expect(clips).toEqual([])
  await page.keyboard.press('Space')
  await expect(page.getByRole('group', { name: '戦場ズーム' })).toBeVisible()
  await expect.poll(() => clips, { timeout: 18000 }).toEqual([
    expect.stringContaining('combat-start.wav'), 'ended',
    expect.stringContaining('/aivis-orders/boats.mp3'), 'ended',
  ])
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

test('grand marshal can fill and reload nine escort stations', async ({ page }, info) => {
  await page.addInitScript(() => {
    const key = 'battleship-campaign-v1'
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ totalScore: 999_999_999, equipment: ['escort-1'] }))
  })
  await openPort(page)
  await page.locator('.port-rank').click()
  const active = page.locator('.rank-table tr[aria-current=true]')
  await expect(active).toContainText('大元帥')
  await expect(active).toBeInViewport()
  await expect(page.locator('.rank-table tbody tr')).toHaveCount(19)
  await page.screenshot({ path: info.outputPath('marshal.png') })
  await page.keyboard.press('Escape')
  await page.locator('[data-panel="fleet"]').click()
  const add = page.locator('[data-escort="escort-1"]')
  for (let i = 0; i < 9; i++) await add.click()
  await expect(add).toBeDisabled()
  await openPort(page)
  await expect(page.locator('[data-panel="fleet"]')).toContainText('9/9')
  await page.locator('[data-panel="fleet"]').click()
  await expect(page.locator('[data-station][data-filled=true]')).toHaveCount(9)
  await page.screenshot({ path: info.outputPath('fleet-nine.png') })
  await page.locator('[data-station="8"]').click()
  await page.getByRole('button', { name: '外す', exact: true }).click()
  await expect(add).toBeEnabled()
})

const legacyButtons = '[data-escort="guard"], [data-escort="aa"], [data-escort="torpedo"]'

test('legacy escorts can move and be removed without restoring the old buttons', async ({ page }) => {
  await page.addInitScript(() => {
    const key = 'battleship-campaign-v1'
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ escorts: ['guard'] }))
  })
  await openPort(page)
  const fleet = page.locator('[data-panel="fleet"]')
  await fleet.click()
  await page.locator('[data-station="0"]').click()
  await expect(page.locator(legacyButtons)).toHaveCount(0)
  await expect(page.getByText(/交代・解除すると再追加できません/)).toBeVisible()
  const last = page.locator('[data-station="8"]')
  await last.click()
  await expect(last).toContainText('護衛艦')
  await last.click()
  await page.getByRole('button', { name: '外す', exact: true }).click()
  await openPort(page)
  await fleet.click()
  await expect(page.locator('[data-station][data-filled=true]')).toHaveCount(0)
  await expect(page.locator(legacyButtons)).toHaveCount(0)
})

test('place, swap and move escorts in any of nine stations at the initial rank', async ({ page }, info) => {
  await page.addInitScript(() => {
    const key = 'battleship-campaign-v1'
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ credits: 5000 }))
  })
  await openPort(page)
  const fleet = page.locator('[data-panel="fleet"]')
  await fleet.click()
  await expect(page.locator('.sd-escort-options')).toHaveCount(0)
  await expect(page.locator(legacyButtons)).toHaveCount(0)
  const cell = (n: number) => page.locator(`[data-station="${n - 1}"]`)
  const role = (id: string) => page.locator(`[data-escort="${id}"]`)
  await cell(9).click()
  await role('destroyer').click()
  await cell(4).click()
  await role('lightCruiser').click()
  await role('cruiser').click()
  await expect(role('destroyer')).toBeDisabled()
  await cell(9).click()
  await cell(4).click()
  await expect(cell(4)).toContainText('駆逐艦')
  await cell(4).click()
  await cell(7).click()
  await cell(7).click()
  await role('cruiser').click()
  await cell(1).click()
  await page.getByRole('button', { name: '外す', exact: true }).click()
  await openPort(page)
  await expect(fleet).toContainText('2/3')
  await fleet.click()
  await expect(cell(1)).toContainText('空き')
  await expect(cell(4)).toContainText('空き')
  await expect(cell(7)).toContainText('重巡洋艦')
  await expect(cell(9)).toContainText('軽巡洋艦')
  await page.screenshot({ path: info.outputPath('stations.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  await cell(9).click()
  await cell(8).click()
  await expect(cell(8)).toContainText('軽巡洋艦')
  await expect(cell(9)).toContainText('空き')
})

test('a saved three-ship escort joins the stage 20 battle against the carrier', async ({ page }) => {
  test.setTimeout(90000)
  // Keep the full transit and all combat ticks, rendering once per simulated second.
  await accelerateBattle(page, 1)
  await page.addInitScript(() => {
    if (!localStorage.getItem('battleship-campaign-v1')) {
      localStorage.setItem('battleship-campaign-v1', JSON.stringify({ stage: 20, unlocked: 20, escorts: ['guard', 'aa', 'torpedo'] }))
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
  await expect(page.locator(legacyButtons)).toHaveCount(0)
  await expect(page.locator('[data-station="0"]')).toContainText('護衛艦')
  await expect(page.locator('[data-station="1"]')).toContainText('防空艦')
  await expect(page.locator('[data-station="2"]')).toContainText('雷撃艦')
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
    const { HUD }: typeof import('../../src/game/ui/hud') = await import(url)
    const render = HUD.prototype.render
    HUD.prototype.render = function (state, ...args) {
      const player = state.entities.get('ship.player')
      if (player?.kind !== 'ship') throw new Error('Missing player ship')
      if (document.body.dataset.reload && player.gallery?.length) {
        // Freeze one reload in the HUD input only, leaving the simulation untouched.
        const gallery = player.gallery.slice()
        const i = gallery.findIndex(g => g.type === 'twin')
        const twin = gallery[i]
        if (!twin) throw new Error('Missing twin gallery mount')
        gallery[i] = { ...twin, spent: 2, ready: state.tick + 36 }
        state = { ...state, entities: new Map(state.entities).set(player.id, { ...player, gallery }) }
      }
      const labels: string[] = []
      const ctx = this['ctx']
      const original = ctx.fillText
      ctx.fillText = function (value, ...coords) {
        labels.push(value)
        original.call(this, value, ...coords)
      }
      try {
        return render.call(this, state, ...args)
      } finally {
        ctx.fillText = original
        document.body.dataset.battleLabels = labels.join('|')
      }
    }
  }, (await hudModule).url())
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await skipOpening(page)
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
