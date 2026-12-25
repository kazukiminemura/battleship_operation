import { test, expect, type Page } from '@playwright/test'

/**
 * The floating audio settings panel is fixed to the top-right corner, where the
 * ship designer keeps its header actions. Regression: the panel used to cover
 * 艦種変更 / 出撃 so a mouse user could not sortie from the designer.
 */
async function openDesigner(page: Page, shipClass?: 'cruiser' | 'battleship'): Promise<void> {
  if (shipClass) await page.addInitScript(type => {
    localStorage.setItem('battleship-campaign-v1', JSON.stringify({ shipClass: type }))
  }, shipClass)
  await page.goto('/')
  const canvas = page.locator('canvas#game-canvas')
  await expect(canvas).toBeVisible()
  // The start screen publishes its スタート region on the first rendered frame.
  await page.waitForTimeout(500)
  const box = await canvas.boundingBox()
  if (!box) throw new Error('Start canvas has no bounds')
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.67)
  await expect(page.locator('.sd-root--design')).toBeVisible()
  await expect(page.locator('.sd-ship-select')).toHaveCount(0)
}

async function openShipSelection(page: Page) {
  await page.locator('.sd-design-menu summary').click()
  await page.getByRole('button', { name: '艦種選択画面へ' }).click()
}

test('initialise restores only the current hull and supports undo in both design modes', async ({ page }, testInfo) => {
  await openDesigner(page, 'cruiser')
  const picker = page.getByLabel('艦船選択')
  await picker.selectOption('hull.cruiser.player')
  const reset = page.getByRole('button', { name: '初期化', exact: true })
  await expect(reset).toBeInViewport()
  await page.getByRole('button', { name: '手動設計' }).click()
  await page.getByRole('button', { name: '船内機関' }).click()
  const turbine = page.locator('button.sd-hlg-component--turbine')
  await turbine.click()
  await page.locator('.sd-selection-delete').click()
  await expect(turbine).toHaveCount(0)
  await reset.click()
  await expect(turbine).toBeVisible()
  await expect(picker).toHaveValue('hull.cruiser.player')
  await page.getByRole('button', { name: /取り消し/ }).click()
  await expect(turbine).toHaveCount(0)
  await page.getByRole('button', { name: 'かんたん設計', exact: true }).click()
  const ready = page.locator('.sd-quick-ready')
  await expect(ready).toContainText('主機がありません')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(reset).toBeInViewport()
  await reset.click()
  await expect(ready).toHaveAttribute('data-ready', 'true')
  await page.screenshot({ path: testInfo.outputPath('initialise.png') })
  await page.getByRole('button', { name: /取り消し/ }).click()
  await expect(ready).toContainText('主機がありません')
})

test('remove all equipment leaves a bare hull and supports undo and automatic refit', async ({ page }, testInfo) => {
  await openDesigner(page)
  const clear = page.getByRole('button', { name: '全装備を外す' })
  const deck = page.locator('button.sd-hlg-component')
  const installed = await deck.count()
  expect(installed).toBeGreaterThan(0)
  await page.getByRole('button', { name: '手動設計' }).click()
  await page.locator('#sd-tab-armor').click()
  const belt = page.getByLabel('舷側防御')
  await belt.selectOption('10cm')
  await clear.click()
  await expect(belt).toHaveValue('none')
  await expect(deck).toHaveCount(0)
  await expect(clear).toBeDisabled()
  await expect(page.locator('.sd-btn-deploy')).toHaveText('要修正')
  await page.getByRole('button', { name: '取り消し' }).click()
  await expect(belt).toHaveValue('10cm')
  await expect(deck).toHaveCount(installed)
  await page.getByRole('button', { name: 'やり直し' }).click()
  await page.getByRole('button', { name: '船内機関' }).click()
  await expect(deck).toHaveCount(0)
  await page.getByRole('button', { name: 'かんたん設計', exact: true }).click()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(clear).toBeInViewport()
  await expect(page.locator('.sd-quick-capacity b').last()).toHaveText('0.0 kt')
  await expect(page.getByRole('button', { name: 'やり直し' })).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: testInfo.outputPath('bare-hull.png') })
  await page.getByRole('button', { name: 'おまかせ', exact: true }).click()
  await expect(page.locator('.sd-quick-ready')).toHaveAttribute('data-ready', 'true')
  await clear.click()
  await expect(deck).toHaveCount(0)
  await page.getByRole('button', { name: '初期化', exact: true }).click()
  await expect(deck).toHaveCount(installed)
})

test('deploy stays clickable while the audio panel is present', async ({ page }) => {
  await openDesigner(page)
  const picker = page.getByRole('combobox', { name: '艦船選択' })
  await expect(picker).toHaveValue('hull.destroyer.basic')
  await expect(picker.locator('option:enabled')).toHaveCount(1)
  await expect(picker.locator('option:disabled')).toHaveCount(2)
  await expect(page.locator('.sd-design-status')).toContainText('駆逐艦 I型')
  const deploy = page.getByRole('button', { name: '出撃', exact: true })
  await expect(deploy).toBeVisible()
  // Expanded panel is wider than the collapsed summary; neither may reach the button.
  await page.getByText('音設定', { exact: true }).click()
  await deploy.click()
  await expect(page.locator('.sd-root')).toHaveCount(0)
})

test('title button on the ship select step stays clickable', async ({ page }) => {
  await openDesigner(page)
  await openShipSelection(page)
  await expect(page.locator('.sd-ship-card:enabled')).toHaveCount(1)
  await expect(page.locator('.sd-ship-card:enabled')).toContainText('駆逐艦')
  await expect(page.locator('.sd-ship-card-class')).toHaveText(['駆逐艦 I型', '巡洋艦 I型', '戦艦 I型'])
  await page.getByRole('button', { name: 'タイトルへ' }).click()
  await expect(page.locator('.sd-root')).toHaveCount(0)
})

for (const name of ['駆逐艦 I型', '巡洋艦 I型', '戦艦 I型']) {
  test(`${name} elevation has a raised stern and a continuous underwater bow`, async ({ page }) => {
    await openDesigner(page, name === '駆逐艦 I型' ? undefined : name === '巡洋艦 I型' ? 'cruiser' : 'battleship')
    await openShipSelection(page)
    await page.locator('.sd-ship-card').filter({ hasText: name }).click()
    const profile = await page.locator('.sd-blueprint svg > path').first().evaluate(node => {
      const path = node as SVGPathElement
      const outline = path.getAttribute('d')!.split('Z')[0]!
      const ctx = document.createElement('canvas').getContext('2d')!
      const shell = new Path2D(outline)
      const draft = path.getBBox().y + path.getBBox().height
      return {
        length: path.getBBox().width,
        stern: ctx.isPointInPath(shell, -460, draft * .6),
        keel: ctx.isPointInPath(shell, 0, draft * .9),
        bulb: ctx.isPointInPath(shell, 473, draft * .6),
        neck: ctx.isPointInPath(shell, 473, 0),
      }
    })
    expect(profile).toEqual({ length: 960, stern: false, keel: true, bulb: name === '戦艦 I型', neck: false })
  })
}

test('automatic AA uses the weapon colour in both battleship drawings', async ({ page }) => {
  await openDesigner(page, 'battleship')
  await openShipSelection(page)
  await page.locator('.sd-ship-card').filter({ hasText: '戦艦 I型' }).click()
  for (const view of ['.sd-blueprint', '.sd-hull-plan-outline']) {
    const batteries = page.locator(view + ' path[data-battery="auto-aa"]')
    await expect(batteries).toHaveCount(2)
    for (const battery of await batteries.all()) {
      await expect(battery).toHaveCSS('stroke', 'rgb(255, 218, 66)')
      await expect(battery.locator('..').locator('path').first()).toHaveCSS('stroke', 'rgb(175, 211, 215)')
    }
  }
})

test('battleship rejects a new turret between the two forward guns', async ({ page }) => {
  await openDesigner(page, 'battleship')
  await openShipSelection(page)
  await page.locator('.sd-ship-card').filter({ hasText: '戦艦 I型' }).click()
  await expect(page.getByRole('combobox', { name: '艦船選択' })).toHaveValue('hull.battleship.basic')
  const mounts = page.locator('button.sd-hlg-component--weapon')
  await expect(mounts).toHaveCount(17)
  // Empty plan cell between the two icons, within the 46 cm gun housings.
  const forward = mounts.first()
  const forwardBox = await forward.boundingBox()
  const aftBox = await mounts.nth(2).boundingBox()
  if (!forwardBox || !aftBox) throw new Error('Missing main battery')
  expect(forwardBox.x).toBeGreaterThan(aftBox.x)
  // Start in inspection mode. Only an explicit weapon choice should paint the grid.
  await expect(page.locator('.sd-hlg-part--active')).toHaveCount(0)
  await page.getByRole('button', { name: '手動設計' }).click()
  await page.getByRole('searchbox').fill('46cm 超重砲')
  await page.locator('button.sd-hlg-part', { hasText: '46cm 超重砲' }).first().click()
  const gap = page.locator('.sd-hlg-cell[aria-label="15,58"]')
  await gap.hover()
  await expect(page.locator('.sd-hlg-placement-ghost--invalid')).toBeVisible()
  await gap.click()
  await expect(page.locator('#sd-toast')).toContainText('干渉')
  await expect(mounts).toHaveCount(17)
  await page.getByRole('button', { name: '配置を終了' }).click()
  await forward.click()
  // The manual toolbar changes the drawing scale. Compare at the same scale.
  const beforeNudge = await forward.boundingBox()
  if (!beforeNudge) throw new Error('Missing selected gun')
  await page.getByRole('button', { name: '艦首へ移動' }).click()
  await expect.poll(async () => (await forward.boundingBox())?.x ?? 0).toBeGreaterThan(beforeNudge.x)
})
test('weapon family search accepts full-width input and reveals matching mounts', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({ credits: 1900, shipClass: 'battleship' })))
  await openDesigner(page)
  await openShipSelection(page)
  await page.locator('.sd-ship-card').last().click()
  await page.getByRole('button', { name: '手動設計' }).click()
  const search = page.getByRole('searchbox')
  await search.fill('４６ｃｍ ６５口径')
  await expect(page.locator('button.sd-hlg-part')).toHaveCount(0)
  await expect(page.locator('.sd-hlg-part-list')).toContainText('主砲 → 大口径砲')
  await search.clear()
  await page.locator('[data-panel="tech"]').click()
  const project = (id: string) => page.locator(`[data-project="${id}"]`)
  const buy = page.locator('[data-develop]')
  await project('artillery-3').click()
  await expect(buy).toBeDisabled()
  await project('artillery-1').click()
  await buy.click()
  await project('artillery-3').click()
  await buy.click()
  await page.locator('.sd-project-types').getByRole('button', { name: /特殊兵装/ }).click()
  await buy.click()
  await expect(page.locator('.sd-campaign[open] header strong')).toHaveText('0')
  await page.getByRole('button', { name: '閉じる', exact: true }).click()
  const group = page.getByRole('button', { name: /光学兵装/ })
  await expect(group).toHaveAttribute('aria-expanded', 'false')
  await search.fill('光学兵装')
  await expect(group).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('.sd-hlg-part-list').getByText('パルスレーザー', { exact: true })).toBeVisible()
  await search.fill('４６ｃｍ ６５口径')
  const gun = page.locator('button.sd-hlg-part', { hasText: '46cm 65口径砲' })
  await expect(gun).toHaveAttribute('title', /射程/)
  await gun.click()
  await expect(gun).toHaveClass(/sd-hlg-part--active/)
})

test('research unlocks one battery and preserves the selected sea and recovered equipment', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({
    stage: 2, unlocked: 2, shipClass: 'battleship', credits: 1405, owned: ['loader'],
  })))
  await openDesigner(page)
  await openShipSelection(page)
  await page.locator('.sd-ship-card').last().click()
  await page.getByRole('button', { name: '手動設計' }).click()
  const search = page.getByRole('searchbox')
  await search.fill('研究開発')
  const names = page.locator('.sd-hlg-part-name')
  await expect(names).toHaveCount(0)
  await page.locator('[data-panel="sea"]').click()
  const area = page.getByRole('combobox', { name: '出撃海域' })
  await expect(area).toHaveValue('2')
  await expect(area.locator('option')).toHaveCount(2)
  await area.selectOption('1')
  await expect(page.getByRole('dialog', { name: '出撃海域' })).toContainText('宮古諸島')
  await expect(page.locator('.sd-tech')).not.toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-panel="sea"]')).toBeFocused()
  await page.locator('[data-panel="tech"]').click()
  await expect(page.getByRole('dialog', { name: '技術開発' })).toBeVisible()
  await expect(area).toHaveCount(0)
  await page.getByRole('button', { name: '基礎研究' }).click()
  const upgrade = page.locator('[data-research="guns"]')
  await upgrade.click()
  await upgrade.click()
  await expect(upgrade).toBeDisabled()
  await page.keyboard.press('Escape')
  await page.locator('[data-panel="fleet"]').click()
  await page.locator('[data-relic="loader"]').click()
  await page.getByRole('button', { name: '閉じる', exact: true }).click()
  await expect(names).toHaveText(['閃光レールガン'])
  await openDesigner(page)
  await openShipSelection(page)
  await page.locator('.sd-ship-card').last().click()
  await page.locator('[data-panel="sea"]').click()
  await expect(area).toHaveValue('1')
  await page.keyboard.press('Escape')
  await page.locator('[data-panel="fleet"]').click()
  await expect(page.locator('[data-relic="loader"]')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await page.locator('[data-panel="tech"]').click()
  await page.getByRole('button', { name: '基礎研究' }).click()
  await expect(page.locator('[data-research="guns"]')).toBeDisabled()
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
  const canvas = page.locator('#game-canvas')
  await page.keyboard.press('m')
  await expect(canvas).toHaveAttribute('data-chart-range', /km/)
  const first = await canvas.getAttribute('data-chart-range')
  await page.keyboard.press('r')
  await page.keyboard.press('r')
  await page.keyboard.press('r')
  await expect(canvas).not.toHaveAttribute('data-chart-range', first!)
  await page.keyboard.press('b')
  await expect(page.locator('.sd-design-status')).toContainText('駆逐艦 I型')
  await deploy.click()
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
  await openDesigner(page)
  await page.locator('[data-panel="sea"]').click()
  const area = page.getByRole('combobox', { name: '出撃海域' })
  await expect(area.locator('optgroup')).toHaveCount(2)
  await expect(area.locator('option')).toHaveCount(11)
  await area.selectOption('11')
  await page.getByRole('button', { name: '閉じる', exact: true }).click()
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await page.keyboard.press('Space')
  await expect(page.getByRole('group', { name: '戦場ズーム' })).toBeVisible()
})

test('a saved three-ship escort joins the stage 20 battle against the carrier', async ({ page }) => {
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
  await openDesigner(page)
  await page.locator('[data-panel="fleet"]').click()
  for (const role of ['guard', 'aa', 'torpedo']) await page.locator('[data-escort="' + role + '"]').click()
  await expect(page.locator('[data-escort="guard"]')).toBeDisabled()
  await openDesigner(page)
  await expect(page.locator('[data-panel="fleet"]')).toContainText('艦隊編成 3/3')
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await page.keyboard.press('Space')
  const canvas = page.locator('#game-canvas')
  await expect(canvas).toHaveAttribute('data-fleet', /護衛1.*防空2.*雷撃3/)
  await expect(canvas).toHaveAttribute('data-boss', /天蓋/)
})

test('quick design starts ready and a single undo removes only the added gun', async ({ page }) => {
  await openDesigner(page)
  await expect(page.getByText('✓ このまま出撃できます')).toBeVisible()
  const mounts = page.locator('button.sd-hlg-component--weapon')
  const count = await mounts.count()
  const status = page.locator('.sd-design-status')
  const original = await status.innerText()
  await page.getByRole('button', { name: '主砲を1基追加' }).click()
  await expect(mounts).toHaveCount(count + 1)
  await expect(page.locator('.sd-quick-info')).toContainText('1基追加')
  await expect(page.locator('.sd-hlg-component--selected')).toHaveCount(1)
  await page.getByRole('button', { name: /取り消し/ }).click()
  await expect(mounts).toHaveCount(count)
  expect(await status.innerText()).toBe(original)
  await page.getByRole('button', { name: /やり直し/ }).click()
  await expect(mounts).toHaveCount(count + 1)
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await expect(page.locator('.sd-root')).toHaveCount(0)
})

test('manual design explains unavailable locations and offers valid ones at a higher mount', async ({ page }) => {
  await openDesigner(page)
  await page.getByRole('button', { name: '手動設計' }).click()
  await page.getByRole('searchbox').fill('12.7cm HE')
  await page.locator('button.sd-hlg-part').first().click()
  await expect(page.locator('.sd-placing')).toContainText('砲台高を変更')
  await page.getByLabel('新規砲台高').selectOption('2')
  const mounts = page.locator('button.sd-hlg-component--weapon')
  const count = await mounts.count()
  await page.getByRole('button', { name: '候補に置く' }).click()
  await expect(page.locator('#sd-toast')).toContainText('基追加')
  expect(await mounts.count()).toBeGreaterThan(count)
  await expect(page.locator('.sd-hlg-cell--valid')).toHaveCount(0)
})

test('manual filters live in one place and controls follow the selected part', async ({ page }) => {
  await openDesigner(page)
  await page.getByRole('button', { name: '手動設計' }).click()
  await expect(page.getByLabel('新規砲台高')).toHaveCount(0)
  await expect(page.getByLabel('左右対称配置')).toHaveCount(0)
  const filter = page.getByRole('combobox', { name: '部品の分類' })
  await expect(filter).toHaveValue('all')
  await filter.selectOption('boiler')
  await expect(page.getByRole('button', { name: '船内機関' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.sd-hlg-part-group-title')).toHaveCount(1)
  await filter.selectOption('weapon')
  await page.getByRole('searchbox').fill('12.7cm HE')
  await page.locator('button.sd-hlg-part').first().click()
  await expect(page.getByLabel('新規砲台高')).toBeVisible()
  await expect(page.getByLabel('左右対称配置')).toBeVisible()
  await page.getByRole('button', { name: '防御', exact: true }).click()
  await expect(page.getByText('防御設定', { exact: true })).toBeVisible()
  await expect(page.getByLabel('新規砲台高')).toHaveCount(0)
})

test('mobile research tree branches independently and retains both upgrades', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({
    credits: 4000, levels: { hull: 5 },
  })))
  const openTree = async () => {
    await openDesigner(page)
    await page.locator('[data-panel="tech"]').click()
    await page.getByRole('button', { name: '基礎研究' }).click()
  }
  await openTree()
  const tree = page.locator('.sd-tech')
  const main = tree.locator('[data-specialty="main-shell"]')
  const secondary = tree.locator('[data-specialty="secondary-shell"]')
  const guns = tree.locator('[data-research="guns"]')
  await tree.getByRole('button', { name: '耐久 Lv.5' }).click()
  await expect(tree.locator('[data-research="hull"]')).toBeDisabled()
  await expect(tree.locator('[data-research="hull"]')).toContainText('最大レベル')
  await expect(tree.locator('[data-specialty="bulkheads"]')).toBeEnabled()
  await tree.getByRole('button', { name: '砲撃 Lv.0' }).click()
  await guns.click()
  await expect(main).toBeDisabled()
  await expect(guns).toContainText('+10% → +20%')
  await guns.click()
  await main.click()
  await expect(main).toBeDisabled()
  await secondary.click()
  await expect(page.locator('.sd-campaign[open] header strong')).toHaveText('0')
  await openTree()
  await expect(main).toContainText('開発済')
  await expect(secondary).toContainText('開発済')
  await expect(guns).toContainText('あと 1,300')
  await tree.getByRole('button', { name: '装填 Lv.0' }).click()
  await expect(tree.locator('[data-specialty="missile-loader"]')).toBeDisabled()
  expect(await tree.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
})

test('ship research requires cruiser first and persists both classes across reloads', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({ credits: 4000, unlocked: 7 })))
  await openDesigner(page)
  await openShipSelection(page)
  const cards = page.locator('.sd-ship-card')
  await expect(cards.nth(1)).toBeDisabled()
  await expect(cards.last()).toBeDisabled()
  await expect(page.getByRole('button', { name: /戦艦を開発/ })).toBeDisabled()
  await cards.first().click()
  await page.locator('[data-panel="tech"]').click()
  await page.getByRole('button', { name: '艦種開発' }).click()
  await page.getByRole('button', { name: /^巡洋艦を開発/ }).click()
  await expect(page.locator('.sd-campaign[open] header strong')).toHaveText('3,000')
  await page.getByRole('button', { name: '閉じる', exact: true }).click()
  const picker = page.getByRole('combobox', { name: '艦船選択' })
  await picker.selectOption('hull.cruiser.player')
  await expect(page.locator('.sd-design-status')).toContainText('巡洋艦 I型')
  await page.locator('.sd-design-menu summary').click()
  await page.getByRole('button', { name: '艦種選択画面へ' }).click()
  await expect(cards.nth(1)).toBeEnabled()
  await expect(cards.last()).toBeDisabled()
  await page.getByRole('button', { name: /戦艦を開発/ }).click()
  await expect(page.locator('.sd-ship-select-title')).toContainText('資金 0')
  await openDesigner(page)
  await openShipSelection(page)
  await expect(page.locator('.sd-ship-card:enabled')).toHaveCount(3)
  await cards.last().click()
  await expect(page.locator('.sd-design-status')).toContainText('戦艦 I型')
  await expect(page.locator('.sd-btn-deploy')).toHaveText('出撃')
})

test('larger hull research expands the active design, preserves weapons and reloads the chosen hull', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({ credits: 1800 })))
  await openDesigner(page)
  await page.getByRole('button', { name: '主砲を1基追加' }).click()
  const status = page.locator('.sd-design-status')
  await expect(status).toContainText('15基')
  await page.locator('[data-panel="tech"]').click()
  await page.getByRole('button', { name: '艦種開発' }).click()
  const ii = page.locator('[data-hull-project="hull.dd.improved"]')
  const iii = page.locator('[data-hull-project="hull.dd.elite"]')
  await expect(iii).toBeDisabled()
  await ii.click()
  await iii.click()
  await expect(page.locator('.sd-campaign[open] header strong')).toHaveText('0')
  await page.getByRole('button', { name: '閉じる', exact: true }).click()
  await expect(status).toContainText('駆逐艦 I型')
  const picker = page.getByRole('combobox', { name: '艦船選択' })
  await picker.selectOption('hull.dd.improved')
  await expect(status).toContainText('3,850t')
  await picker.selectOption('hull.dd.elite')
  await expect(status).toContainText('4,375t')
  await expect(status).toContainText('15基')
  await picker.selectOption('hull.destroyer.basic')
  await expect(status).toContainText('15基')
  await picker.selectOption('hull.dd.elite')
  await page.locator('.sd-btn-deploy').click()
  await expect(page.locator('.sd-root')).toHaveCount(0)
  await openDesigner(page)
  await expect(status).toContainText('駆逐艦 III型')
  await expect(status).toContainText('15基')
})

test('direct ship selection restores drafts and deploys the selected class', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openDesigner(page, 'battleship')
  const picker = page.getByRole('combobox', { name: '艦船選択' })
  const status = page.locator('.sd-design-status')
  await page.getByRole('button', { name: '主砲を1基追加' }).click()
  await picker.selectOption('hull.cruiser.player')
  await expect(status).toContainText('巡洋艦 I型')
  await picker.selectOption('hull.destroyer.basic')
  await expect(status).toContainText('15基')
  await picker.selectOption('hull.battleship.basic')
  await expect(status).toContainText('戦艦 I型')
  await page.locator('.sd-btn-deploy').click()
  await expect(page.locator('.sd-root')).toHaveCount(0)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('battleship-freeform-designer-v1')!).design.shipClass)).toBe('battleship')
})

test('research icons keep labels and costs readable on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await openDesigner(page)
  await page.locator('[data-panel="tech"]').click()
  const dialog = page.getByRole('dialog', { name: '技術開発' })
  await expect(dialog.locator('.sd-tech-mode button')).toHaveText(['設計部品', '艦種開発', '基礎研究', '改装・僚艦'])
  const info = dialog.locator('.sd-project-info')
  const ownParts = info.locator(':scope > ul > li')
  await expect(info.locator('strong')).toContainText('自艦用 ' + await ownParts.count() + '種')
  await expect(info.locator('details')).not.toHaveAttribute('open')
  await expect(dialog.locator('[data-develop]')).toHaveCount(1)
  const families = dialog.locator('.sd-project-types button')
  await expect(families).toHaveCount(6)
  for (const family of await families.all()) {
    await family.click()
    await expect(dialog.locator('[data-project] svg[aria-hidden="true"]')).toHaveCount(5)
    await expect(dialog.locator('[data-develop]')).toContainText('500')
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  }
  await dialog.getByRole('button', { name: '艦種開発', exact: true }).click()
  await expect(dialog.locator('.sd-hull-level svg')).toHaveCount(3)
  await dialog.getByRole('button', { name: '基礎研究', exact: true }).click()
  await expect(dialog.locator('.sd-level-meter span')).toHaveCount(5)
  await expect(dialog.locator('.sd-base-progress button')).toHaveCount(1)
  await expect(dialog.locator('.sd-tech-node svg')).toHaveCount(3)
  await expect(dialog.getByRole('button', { name: '砲撃 Lv.0', exact: true })).toBeVisible()
})

test('fleet research unlocks refits and escort selection on a narrow screen', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({ credits: 3400 })))
  await openDesigner(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('[data-panel="tech"]').click()
  await page.getByRole('button', { name: '改装・僚艦', exact: true }).click()
  await page.locator('[data-project="frame-2"]').click()
  await expect(page.locator('[data-develop="frame-2"]')).toBeDisabled()
  for (const id of ['frame-1', 'frame-2', 'forward-1', 'aft-1', 'support-1', 'escort-1']) {
    await page.locator('button[data-family="' + id.split('-')[0] + '"]').click()
    await page.locator('[data-project="' + id + '"]').click()
    await page.locator('[data-develop="' + id + '"]').click()
    if (id !== 'escort-1') await page.locator('[data-refit="' + id + '"]').click()
  }
  await expect(page.locator('.sd-project-info')).toContainText('編成可能')
  await page.setViewportSize({ width: 320, height: 568 })
  expect(await page.locator('dialog[open]').evaluate(d => d.scrollWidth <= d.clientWidth)).toBe(true)
  await page.locator('dialog[open] .sd-campaign-close').click()
  for (const view of ['side', 'plan']) {
    const drawing = page.locator('[data-refit-view="' + view + '"]')
    await expect(drawing).toHaveAttribute('d', /M.+L/)
    await expect(drawing).toHaveAttribute('pointer-events', 'none')
  }
  await page.locator('[data-panel="fleet"]').click()
  await page.locator('[data-escort="escort-1"]').click()
  await expect(page.locator('[data-remove-escort="0"]')).toContainText('直衛駆逐艦')
  await page.reload()
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('battleship-campaign-v1')!))).toMatchObject({
    credits: 0, refits: ['frame-2', 'forward-1', 'aft-1', 'support-1'], escorts: ['escort-1'],
  })
})

test('centreline placement and auxiliary equipment without grid placement', async ({ page }) => {
  await openDesigner(page)
  await page.getByRole('button', { name: '手動設計' }).click()
  const search = page.getByRole('searchbox')
  const status = page.locator('.sd-design-status')
  const original = await status.innerText()
  const mounted = page.locator('button.sd-hlg-component')
  const count = await mounted.count()
  for (const name of ['小型煙突', '小型艦橋']) {
    await search.fill(name)
    await page.locator('button.sd-hlg-part', { hasText: name }).first().click()
    await expect(page.getByLabel('左右対称配置')).toHaveCount(0)
    const rows = await page.locator('.sd-hlg-cell--valid').evaluateAll(cells =>
      [...new Set(cells.map(cell => (cell as HTMLElement).style.gridRow))])
    expect(rows).toHaveLength(1)
  }
  await search.fill('射撃管制レーダー')
  const radar = page.locator('[data-equip-aux="part.aux.radar"]')
  await radar.click()
  await expect(page.locator('.sd-context')).toContainText('配置は不要')
  await expect(radar).toContainText('1基')
  await expect(status).not.toHaveText(original)
  await expect(mounted).toHaveCount(count)
  await expect(page.locator('.sd-hlg-cell--valid')).toHaveCount(0)
  await page.getByRole('button', { name: /取り消し/ }).click()
  expect(await status.innerText()).toBe(original)
  await page.getByRole('button', { name: /やり直し/ }).click()
  await page.getByRole('button', { name: '搭載', exact: true }).click()
  await page.locator('[data-remove-aux="part.aux.radar"]').click()
  expect(await status.innerText()).toBe(original)
})

test('national research is filtered, gated and saved with the deployed design', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({ credits: 5000 })))
  await openDesigner(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('[data-panel="tech"]').click()
  await page.getByRole('button', { name: '艦種開発', exact: true }).click()
  await page.getByRole('button', { name: '各国船体', exact: true }).click()
  const project = (n: number) => page.locator('[data-national-project="hull.national.jp.dd.' + n + '"]')
  await expect(project(2)).toBeDisabled()
  await project(1).click()
  await project(2).click()
  await page.getByLabel('建造国').selectOption('英国型')
  await page.getByLabel('船体の種類').selectOption('空母')
  await page.getByLabel('船体名で検索').fill('空母I(英)')
  // Substring search also matches the special carrier, but not the submarine carrier family.
  await expect(page.locator('[data-national-project]')).toHaveCount(2)
  await expect(page.locator('[data-national-project="hull.national.uk.cv.1"]')).toBeDisabled()
  await expect(page.locator('[data-national-project="hull.national.uk.cv.special.1"]')).toBeDisabled()
  expect(await page.locator('dialog[open]').evaluate(d => d.scrollWidth <= d.clientWidth)).toBe(true)
  await page.locator('dialog[open] .sd-campaign-close').click()
  await page.getByLabel('艦船選択').selectOption('hull.national.jp.dd.2')
  await expect(page.locator('.sd-design-status')).toContainText('駆逐艦Ⅱ(日)')
  await page.locator('.sd-btn-deploy').click()
  await expect(page.locator('.sd-root')).toHaveCount(0)
  await openDesigner(page)
  await expect(page.getByLabel('艦船選択')).toHaveValue('hull.national.jp.dd.2')
})

test('おまかせ restores propulsion on the selected hull in one undoable edit', async ({ page }, testInfo) => {
  // Reuse the same module instance even when Vite adds an HMR timestamp.
  const hudModule = page.waitForResponse(r => new URL(r.url()).pathname === '/src/game/ui/hud.ts')
  await openDesigner(page, 'battleship')
  const picker = page.getByLabel('艦船選択')
  await picker.selectOption('hull.battleship.basic')
  await page.getByRole('button', { name: '手動設計' }).click()
  await page.getByRole('button', { name: '船内機関' }).click()
  await page.locator('button.sd-hlg-component--turbine').click()
  await page.locator('.sd-selection-delete').click()
  await page.getByRole('button', { name: 'かんたん設計', exact: true }).click()
  await expect(page.locator('.sd-quick-ready')).toContainText('主機がありません')
  const auto = page.getByRole('button', { name: 'おまかせ', exact: true })
  await auto.click()
  await expect(picker).toHaveValue('hull.battleship.basic')
  await expect(page.locator('.sd-quick-info')).toContainText('おまかせ配置完了')
  await expect(page.locator('.sd-quick-ready')).toHaveAttribute('data-ready', 'true')
  await page.screenshot({ path: testInfo.outputPath('auto.png') })
  await page.getByRole('button', { name: /取り消し/ }).click()
  await expect(page.locator('.sd-quick-ready')).toContainText('主機がありません')
  await page.getByRole('button', { name: /やり直し/ }).click()
  const speed = await page.locator('.sd-quick-capacity b').last().innerText()
  await page.evaluate(async url => {
    const { HUD } = await import(url)
    const { KNOTS_PER_UNIT } = await import('/src/game/simulation/movement.ts')
    const render = HUD.prototype.render
    HUD.prototype.render = function (state, ...args) {
      const player = state.entities.get('ship.player')
      document.body.dataset.maxKnots = (player.maxSpeed * KNOTS_PER_UNIT).toFixed(1) + ' kt'
      return render.call(this, state, ...args)
    }
  }, (await hudModule).url())
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await expect(page.locator('.sd-root')).toHaveCount(0)
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('battleship-freeform-designer-v1')!).design)
  await page.keyboard.press('Space')
  await expect(page.locator('body')).toHaveAttribute('data-max-knots', speed)
  expect(saved.hullTemplateId).toBe('hull.battleship.basic')
  expect(saved.components).toEqual(expect.arrayContaining(['weapon', 'boiler', 'turbine', 'funnel'].map(category =>
    expect.objectContaining({ category }))))
})

test('automatic AA has its own ammunition and reload display on both battle layouts', async ({ page }, testInfo) => {
  const hudModule = page.waitForResponse(r => new URL(r.url()).pathname === '/src/game/ui/hud.ts')
  await openDesigner(page, 'battleship')
  await page.getByLabel('艦船選択').selectOption('hull.battleship.basic')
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
  await expect(page.locator('.sd-root')).toHaveCount(0)
  await page.keyboard.press('Space')
  const body = page.locator('body')
  await expect(body).toHaveAttribute('data-battle-labels', /自動対空.*高角砲.*残弾 6480.*装填済 12\/12基.*機銃.*残弾 54000.*装填済 20\/20基/)
  await body.evaluate(el => { el.dataset.reload = 'true' })
  await expect(body).toHaveAttribute('data-battle-labels', /残弾 6478.*装填済 11\/12基.*次まで 1.2秒/)
  await page.screenshot({ path: testInfo.outputPath('aa-desktop.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(body).toHaveAttribute('data-battle-labels', /個別射撃.*自動対空.*次まで 1.2秒.*機銃/)
  await page.screenshot({ path: testInfo.outputPath('aa-compact.png') })
})

test('higher power batteries occupy more deck space', async ({ page }, testInfo) => {
  await openDesigner(page, 'battleship')
  await page.getByLabel('艦船選択').selectOption('hull.battleship.basic')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.evaluate(() => {
    const key = 'battleship-freeform-designer-v1'
    const saved = JSON.parse(localStorage.getItem(key)!)
    const guns = saved.design.components.filter(p => p.partId.includes('.gun.'))
    saved.design.components = ['coil.small', 'rail.ultimate', 'gravity'].map((id, i) => ({
      ...guns[i], partId: 'part.weapon.weapon.gun.' + id, cell: { c: guns[i].cell.c, r: 40 + i * 55 },
      rotation: 0, mountHeight: 0, barrels: 1,
    }))
    localStorage.setItem(key, JSON.stringify(saved))
  })
  await page.getByRole('button', { name: '読込', exact: true }).click()
  const guns = page.locator('button.sd-hlg-component--weapon')
  await expect(guns).toHaveCount(3)
  await page.screenshot({ path: testInfo.outputPath('power.png') })
  const areas = await guns.evaluateAll(nodes => nodes.map(node => {
    const box = node.getBoundingClientRect()
    return box.width * box.height
  }))
  expect(areas[1]).toBeGreaterThan(areas[0]!)
  expect(areas[2]).toBeGreaterThan(areas[1]!)
})

test('おまかせ staggers mirrored pulse guns on battleship III', async ({ page }, testInfo) => {
  await page.addInitScript(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({
    shipClass: 'battleship', hullLevels: { battleship: 3 }, equipment: ['defense-1', 'defense-2'],
  })))
  await page.setViewportSize({ width: 1800, height: 960 })
  await openDesigner(page)
  await page.getByLabel('艦船選択').selectOption('hull.bb.super')
  await page.getByRole('button', { name: 'おまかせ', exact: true }).click()
  await expect(page.locator('.sd-quick-info')).toContainText('おまかせ配置完了')
  await expect(page.locator('button.sd-hlg-component[aria-label*="パルス機銃"]')).toHaveCount(4)
  await expect(page.locator('.sd-fire-status')).toContainText('射線遮蔽なし')
  await page.screenshot({ path: testInfo.outputPath('staggered.png') })
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await expect(page.locator('.sd-root')).toHaveCount(0)
})

test('pulse gun sectors point outboard on both sides of the design', async ({ page }, testInfo) => {
  await page.addInitScript(() => localStorage.setItem('battleship-campaign-v1',
    JSON.stringify({ shipClass: 'cruiser', equipment: ['defense-1', 'defense-2'] })))
  await openDesigner(page)
  await page.getByLabel('艦船選択').selectOption('hull.cruiser.player')
  await page.getByRole('button', { name: 'おまかせ', exact: true }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.evaluate(() => {
    const key = 'battleship-freeform-designer-v1'
    const saved = JSON.parse(localStorage.getItem(key)!)
    for (const part of saved.design.components) {
      if (!part.partId.includes('.secondary.')) continue
      part.partId = 'part.weapon.weapon.secondary.pulse.30mm'
      part.barrels = 4
    }
    localStorage.setItem(key, JSON.stringify(saved))
  })
  await page.getByRole('button', { name: '読込', exact: true }).click()
  const guns = page.locator('button.sd-hlg-component[aria-label*="パルス機銃"]')
  await expect(guns).toHaveCount(2)
  const top = await guns.evaluateAll(nodes => Number(nodes[0]!.getBoundingClientRect().y > nodes[1]!.getBoundingClientRect().y))
  for (const [index, side, sign] of [[top, '左舷', -1], [1 - top, '右舷', 1]] as const) {
    await guns.nth(index).click()
    await expect(page.locator('.sd-hlg-arc-label')).toHaveText(side + ' 220°')
    const direction = await page.locator('.sd-hlg-arc-safe').evaluate(node => {
      const path = node as SVGPathElement
      return path.getPointAtLength(path.getTotalLength() / 2).y - path.getPointAtLength(0).y
    })
    expect(direction * sign).toBeGreaterThan(0)
    await page.screenshot({ path: testInfo.outputPath('pulse-' + side + '.png') })
  }
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await expect(page.locator('.sd-root')).toHaveCount(0)
})

test('おまかせ mirrors matching launchers on the starting destroyer', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1800, height: 960 })
  await openDesigner(page)
  await page.getByRole('button', { name: 'おまかせ', exact: true }).click()
  await expect(page.locator('.sd-quick-info')).toContainText('おまかせ配置完了')
  await page.screenshot({ path: testInfo.outputPath('destroyer.png') })
  const racks = page.locator('button.sd-hlg-component--weapon[aria-label^="61cm 重魚雷"]')
  const positions = await racks.evaluateAll(nodes => nodes.map((node, index) =>
    ({ index, y: node.getBoundingClientRect().top })).sort((a, b) => a.y - b.y))
  for (const [rack, side] of [[positions[0]!, '左舷'], [positions.at(-1)!, '右舷']] as const) {
    await racks.nth(rack.index).click()
    await expect(page.locator('.sd-hlg-arc-label')).toHaveText(side + ' 86°')
    await page.screenshot({ path: testInfo.outputPath(side + '.png') })
  }
  await page.locator('.sd-btn-deploy').click()
  await expect(page.locator('.sd-root')).toHaveCount(0)
  const parts = await page.evaluate(() => JSON.parse(localStorage.getItem('battleship-freeform-designer-v1')!).design.components)
  const center = parts.find(p => p.category === 'bridge').cell.c
  const launchers = parts.filter(p => p.partId.includes('.torpedo.'))
  expect(launchers).toHaveLength(4)
  expect(launchers.filter(p => p.cell.c !== center)).toHaveLength(2)
  for (const p of launchers) {
    if (p.cell.c === center) continue
    expect(p.rotation).toBe(90)
    expect(launchers).toContainEqual(expect.objectContaining({
      partId: p.partId, barrels: p.barrels, cell: { c: 2 * center - p.cell.c, r: p.cell.r },
    }))
  }
})

test('a weapon moved off centre can be mirrored automatically or on demand', async ({ page }, testInfo) => {
  await openDesigner(page)
  const guns = page.locator('button.sd-hlg-component--weapon[aria-label^="20mm"]')
  const mirror = page.getByRole('button', { name: '反対舷に複製' })
  const toggle = page.getByLabel('左右対称配置')
  await expect(guns).toHaveCount(4)
  await guns.nth(1).click()
  await page.locator('.sd-selection-delete').click()
  await guns.first().click()
  await expect(mirror).toBeVisible()
  await toggle.uncheck()
  const right = page.getByRole('button', { name: '右舷へ移動' })
  await right.click()
  await right.click()
  await expect(mirror).toHaveCount(0)
  await toggle.check()
  const left = page.getByRole('button', { name: '左舷へ移動' })
  await left.click()
  await expect(guns).toHaveCount(4)
  await expect(mirror).toHaveCount(0)
  await page.getByRole('button', { name: /取り消し/ }).click()
  await expect(guns).toHaveCount(3)
  await guns.first().click()
  const box = await guns.first().boundingBox()
  if (!box) throw new Error('Missing centreline gun')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2, box.y - box.height * 1.5, { steps: 5 })
  await page.mouse.up()
  await expect(guns).toHaveCount(4)
  await page.getByRole('button', { name: /取り消し/ }).click()
  await expect(guns).toHaveCount(3)
  await guns.first().click()
  await toggle.uncheck()
  await left.click()
  await expect(guns).toHaveCount(3)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(mirror).toBeInViewport()
  await page.screenshot({ path: testInfo.outputPath('mirror-mobile.png') })
  await mirror.click()
  await expect(guns).toHaveCount(4)
  await expect(mirror).toHaveCount(0)
  await page.locator('.sd-btn-deploy').click()
  await expect(page.locator('.sd-root')).toHaveCount(0)
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('battleship-freeform-designer-v1')!).design)
  const mounts = saved.components.filter(c => c.partId.endsWith('aa.20mm.dd'))
  expect(mounts.at(-1)).toMatchObject({ weaponSlot: mounts[0].weaponSlot, rotation: 90, cell: { c: 7, r: mounts[0].cell.r } })
})

test('gun warnings keep both drawings stationary when selecting and changing height', async ({ page }, testInfo) => {
  await openDesigner(page, 'cruiser')
  await page.getByLabel('艦船選択').selectOption('hull.cruiser.player')
  await page.getByRole('button', { name: 'おまかせ', exact: true }).click()
  await expect(page.locator('.sd-quick-info')).toContainText('おまかせ配置完了')
  const drawings = () => page.locator('.sd-blueprint, .sd-hlg-grid-wrap').evaluateAll(nodes =>
    nodes.map(node => node.getBoundingClientRect().toJSON()))
  const original = await drawings()
  expect(original).toHaveLength(2)
  await page.locator('button.sd-hlg-component--weapon[aria-label*="砲台高2m、180度"]').click()
  const height = page.getByLabel('選択砲台の高さ')
  await expect(height).toHaveValue('2')
  expect(await drawings()).toEqual(original)
  await height.selectOption('0')
  await expect(page.locator('.sd-fire-warning')).toContainText('後方')
  await expect(page.locator('[data-blocked-line]')).toHaveCount(1)
  await expect(page.locator('.sd-quick-ready')).toHaveAttribute('data-ready', 'true')
  expect(await drawings()).toEqual(original)
  await page.screenshot({ path: testInfo.outputPath('blocked.png') })
  await height.selectOption('2')
  await expect(page.locator('.sd-fire-warning')).toHaveCount(0)
  expect(await drawings()).toEqual(original)
  await page.getByRole('button', { name: '手動設計' }).click()
  await page.getByRole('button', { name: '船内機関' }).click()
  await expect(page.locator('[data-turret-ring="plan"]').first()).toBeVisible()
  await expect(page.locator('[data-turret-ring="side"]').first()).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('rings.png') })
  await page.getByRole('button', { name: '上部構造', exact: true }).click()
  await page.locator('button.sd-hlg-component--weapon[aria-label*="砲台高4m、0度"]').click()
  await height.selectOption('2')
  await expect(page.locator('.sd-fire-warning')).toContainText('前方')
  await page.screenshot({ path: testInfo.outputPath('forward.png') })
})
