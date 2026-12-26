import { test, expect, type Page } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const draw = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (text === 'スタート') this.canvas.dataset.startReady = 'true'
      return draw.call(this, text, x, y, maxWidth)
    }
  })
})

/**
 * The floating audio settings panel is fixed to the top-right corner, where the
 * ship designer keeps its header actions. Regression: the panel used to cover
 * 艦種変更 / 出撃 so a mouse user could not sortie from the designer.
 */
async function openPort(page: Page, shipClass?: 'cruiser' | 'battleship'): Promise<void> {
  if (shipClass) await page.addInitScript(type => {
    localStorage.setItem('battleship-campaign-v1', JSON.stringify({ shipClass: type }))
  }, shipClass)
  await page.goto('/')
  const canvas = page.locator('canvas#game-canvas')
  await expect(canvas).toBeVisible()
  // The start screen publishes its スタート region on the first rendered frame.
  await expect(canvas).toHaveAttribute('data-start-ready', 'true')
  const box = await canvas.boundingBox()
  if (!box) throw new Error('Start canvas has no bounds')
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.67)
  await expect(page.locator('.home-port')).toBeVisible()
}

async function returnToPort(page: Page) {
  await page.getByRole('button', { name: '母港へ', exact: true }).click()
  await expect(page.locator('.home-port')).toBeVisible()
}

async function enterDesigner(page: Page) {
  await page.locator('[data-panel="design"]').click()
  await expect(page.locator('.sd-root--design')).toBeVisible()
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  await expect(page.locator('.sd-ship-select')).toHaveCount(0)
}

async function openDesigner(page: Page, shipClass?: 'cruiser' | 'battleship') {
  await openPort(page, shipClass)
  await enterDesigner(page)
}

async function openFundedDesigner(page: Page, shipClass = 'destroyer') {
  await page.addInitScript(shipClass => {
    localStorage.setItem('battleship-campaign-v1', JSON.stringify({ shipClass, credits: 50000 }))
  }, shipClass)
  await openDesigner(page)
}

async function purchaseAndDeploy(page: Page) {
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await page.getByRole('button', { name: '購入して出撃', exact: true }).click()
}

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

for (const name of ['駆逐艦 原型', '巡洋艦 原型', '戦艦 原型']) {
  test(`${name} elevation has a raised stern and a continuous underwater bow`, async ({ page }) => {
    await openDesigner(page, name === '駆逐艦 原型' ? undefined : name === '巡洋艦 原型' ? 'cruiser' : 'battleship')
    await page.getByLabel('艦船選択').selectOption({ label: name })
    const margins = await page.locator('.sd-blueprint svg').evaluate(svg => {
      const top = svg.getBoundingClientRect().top
      const dimensions = svg.querySelector(':scope > path:last-of-type')
      if (!dimensions) throw new Error('Missing dimension line')
      const bounds = Array.from(svg.children)
        // The empty placement layer reports a zero-size box at the SVG origin.
        .filter(child => !child.matches('g:empty'))
        // The placement guide is fixed to the scale, outside the ship silhouette.
        .filter(child => child !== dimensions && child.tagName !== 'text' && !child.matches('.sd-placement-stations, .sd-free-stations'))
        .map(child => child.getBoundingClientRect())
      return {
        above: Math.min(...bounds.map(rect => rect.top)) - top,
        below: dimensions.getBoundingClientRect().top - Math.max(...bounds.map(rect => rect.bottom)),
      }
    })
    expect(Math.min(margins.above, margins.below)).toBeGreaterThan(0)
    expect(Math.abs(margins.above - margins.below)).toBeLessThan(10)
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
    expect(profile).toEqual({ length: 960, stern: false, keel: true, bulb: name === '戦艦 原型', neck: false })
  })
}

async function openBattleshipWithGallery(page: Page) {
  await page.addInitScript(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({
    shipClass: 'battleship', equipment: ['part.funnel.large'],
  })))
  await openDesigner(page)
  await page.getByLabel('艦船選択').selectOption('hull.battleship.basic')
  await expect(page.locator('path[data-battery="auto-aa"]')).toHaveCount(0)
  const manage = page.getByRole('button', { name: '設計図管理', exact: true })
  await manage.click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.evaluate(() => {
    const key = 'battleship-freeform-designer-v1'
    const saved = JSON.parse(localStorage.getItem(key)!)
    for (const part of saved.design.components) {
      if (part.category === 'bridge') part.partId = 'part.bridge.bb'
      if (part.category === 'funnel') part.partId = 'part.funnel.large'
    }
    localStorage.setItem(key, JSON.stringify(saved))
  })
  await manage.click()
  await page.getByRole('button', { name: '読込', exact: true }).click()
}

test('automatic AA uses the weapon colour in both battleship drawings', async ({ page }) => {
  await openBattleshipWithGallery(page)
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
  await page.addInitScript(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({
    shipClass: 'battleship', equipment: ['artillery-1', 'artillery-2', 'artillery-3', 'artillery-4'],
  })))
  await openDesigner(page)
  await page.getByLabel('艦船選択').selectOption('hull.battleship.basic')
  await page.getByRole('button', { name: '設計図管理', exact: true }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.evaluate(() => {
    const key = 'battleship-freeform-designer-v1'
    const saved = JSON.parse(localStorage.getItem(key)!)
    for (const part of saved.design.components) {
      if (part.partId.includes('.gun.')) part.partId = 'part.weapon.weapon.gun.460mm'
    }
    localStorage.setItem(key, JSON.stringify(saved))
  })
  await page.getByRole('button', { name: '設計図管理', exact: true }).click()
  await page.getByRole('button', { name: '読込', exact: true }).click()
  await expect(page.getByRole('combobox', { name: '艦船選択' })).toHaveValue('hull.battleship.basic')
  const mounts = page.locator('button.sd-hlg-component--weapon')
  await expect(mounts).toHaveCount(12)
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
  await gap.focus()
  await expect(page.locator('.sd-hlg-placement-ghost--invalid')).toBeVisible()
  await gap.press('Enter')
  await expect(page.locator('#sd-toast')).toContainText('干渉')
  await expect(mounts).toHaveCount(12)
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
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({ credits: 5600, shipClass: 'battleship' })))
  await openDesigner(page)
  await page.getByLabel('艦船選択').selectOption('hull.battleship.basic')
  await page.getByRole('button', { name: '手動設計' }).click()
  const search = page.getByRole('searchbox')
  await search.fill('４６ｃｍ ６５口径')
  await expect(page.locator('button.sd-hlg-part')).toHaveCount(0)
  await expect(page.locator('.sd-hlg-part-list')).toContainText('主砲 → 大口径砲')
  await search.clear()
  await returnToPort(page)
  await page.locator('[data-panel="tech"]').click()
  const project = (id: string) => page.locator(`[data-reward="${id}"]`)
  const buy = (id: string) => page.locator(`[data-develop="artillery-${id}@${id.startsWith('4.') ? 'length' : 'bore'}"]`)
  await project('artillery-3.2').click()
  await expect(buy('3.2')).toBeDisabled()
  await page.getByRole('button', { name: /先に「14cm/ }).click()
  await expect(buy('1.1')).toContainText('開発済')
  for (const id of ['1.2', '1.3', '2.1', '2.2', '2.3', '3.1', '3.2', '4.1', '4.2', '4.3', '4.4', '4.5', '4.6', '4.7']) {
    await buy(id).click()
  }
  await page.locator('.sd-project-types').getByRole('button', { name: /特殊兵装/ }).click()
  const special = page.getByRole('region', { name: '特殊兵装の性能比較' })
  await expect(special.locator('h4')).toHaveText(['照射レーザー', '対空レーザー', 'リングレーザー', 'α〜εレーザー'])
  await expect(special.locator('.sd-model-mark').last()).toHaveText('Ⅴ')
  await expect(special.locator('.sd-national-row').first()).toContainText('攻撃力')
  await special.locator('[data-develop="part.weapon.weapon.gun.laser"]').click()
  await page.getByRole('button', { name: /粒子・ビーム/ }).click()
  await expect(special.locator('[data-develop]')).toHaveCount(17)
  await special.getByRole('button', { name: '先にクリプトンレーザーへ' }).click()
  await expect(special.locator('[data-develop="part.weapon.weapon.gun.laser"]')).toContainText('開発済')
  await page.getByRole('button', { name: /電磁砲・超兵器/ }).click()
  await expect(special.locator('[data-develop]')).toHaveCount(8)
  await expect(page.locator('.sd-campaign[open] header strong')).toHaveText('2,090')
  await returnToPort(page)
  await enterDesigner(page)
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
  // This route visits the designer, chart, research and fleet twice across a reload.
  test.setTimeout(60000)
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({
    stage: 2, unlocked: 2, shipClass: 'battleship', credits: 21405, owned: ['loader'],
  })))
  await openDesigner(page)
  await page.getByLabel('艦船選択').selectOption('hull.battleship.basic')
  await page.getByRole('button', { name: '手動設計' }).click()
  const search = page.getByRole('searchbox')
  await search.fill('研究開発')
  const names = page.locator('.sd-hlg-part-name')
  await expect(names).toHaveCount(0)
  await returnToPort(page)
  await page.locator('[data-panel="sea"]').click()
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  const area = page.getByRole('combobox', { name: '出撃海域' })
  await expect(area).toHaveValue('2')
  await expect(area.locator('option')).toHaveCount(2)
  await area.selectOption('1')
  await expect(page.getByRole('dialog', { name: '作戦海図' })).toContainText('宮古諸島')
  await expect(page.locator('.sd-tech')).not.toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-panel="sea"]')).toBeFocused()
  await page.locator('[data-panel="tech"]').click()
  await expect(page.getByRole('dialog', { name: '技術開発' })).toBeVisible()
  await expect(area).toHaveCount(0)
  await page.getByRole('button', { name: '基礎研究' }).click()
  const upgrade = page.locator('[data-research="guns"]')
  for (let rank = 1; rank < 5; rank++) await upgrade.click()
  await expect(upgrade).toContainText('解禁　閃光レールガン')
  await upgrade.click()
  await expect(upgrade).toBeDisabled()
  await page.getByRole('button', { name: 'レア装備', exact: true }).click()
  await page.locator('[data-relic="loader"]').click()
  await returnToPort(page)
  await enterDesigner(page)
  await expect(names).toHaveText(['閃光レールガン'])
  await openDesigner(page)
  await page.getByLabel('艦船選択').selectOption('hull.battleship.basic')
  await returnToPort(page)
  await page.locator('[data-panel="sea"]').click()
  await expect(area).toHaveValue('1')
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-panel="sea"]')).toBeFocused()
  await page.locator('[data-panel="tech"]').click()
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  await page.getByRole('button', { name: 'レア装備', exact: true }).click()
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

test('mounted weapons and auxiliaries stay in view across design modes and tabs', async ({ page }) => {
  await openDesigner(page)
  const slots = page.getByRole('button', { name: /^兵装スロット/ })
  const aux = page.getByRole('list', { name: '補助兵装一覧' })
  await expect(slots).toHaveCount(8)
  await expect(aux.getByRole('button', { name: /^補助兵装スロット[1-8] 空$/ })).toHaveCount(8)
  await slots.first().click()
  await page.keyboard.press('Escape')
  await expect(slots.first()).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.sd-hlg-component--selected')).toHaveCount(1)
  await page.setViewportSize({ width: 320, height: 568 })
  await page.getByRole('button', { name: '手動設計' }).click()
  for (const tab of ['parts', 'loadout', 'stats', 'armor']) {
    await page.locator('#sd-tab-' + tab).click()
    await expect(slots.first()).toBeInViewport({ ratio: 1 })
    await expect(slots.last()).toBeInViewport({ ratio: 1 })
    await expect(aux).toBeInViewport({ ratio: 1 })
    await expect(page.locator('.sd-plan-viewport')).toBeVisible()
  }
})

test('caliber changes retain main gun count and switch secondary models before deployment', async ({ page }, testInfo) => {
  await page.addInitScript(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({
    shipClass: 'cruiser', credits: 50000,
    equipment: ['artillery-4.1@length', 'part.weapon.weapon.secondary.100mm.cl', 'part.weapon.weapon.secondary.127mm.twin'],
  })))
  await openDesigner(page)
  await page.getByLabel('艦船選択').selectOption('hull.cruiser.player')
  await page.getByRole('button', { name: '一括操作' }).click()
  await page.getByRole('button', { name: '初期化', exact: true }).click()
  const mounts = page.locator('button.sd-hlg-component--weapon')
  await mounts.first().click()
  await page.getByRole('button', { name: '兵装設定', exact: true }).click()
  const bore = page.getByLabel('主砲の内径')
  await expect(bore.locator('option')).toHaveCount(2)
  await bore.selectOption('127')
  await page.getByLabel('主砲の砲身長（口径）').selectOption('part.weapon.weapon.gun.127mm.l35')
  await expect(mounts.and(page.locator('[aria-label^="12.7cm 35口径砲"]'))).toHaveCount(2)
  await page.screenshot({ path: testInfo.outputPath('caliber.png') })
  await page.locator('.sd-loadout-slot-cell').nth(1).click()
  await page.locator('.sd-refit-options button').filter({ hasText: '10cm 高角砲' }).click()
  await page.locator('button.sd-hlg-component[aria-label^="10cm 高角砲"]').first().click()
  await page.getByRole('button', { name: '兵装設定', exact: true }).click()
  await page.getByLabel('副砲の口径・砲身長').selectOption('part.weapon.weapon.secondary.127mm.twin')
  await expect(page.locator('button.sd-hlg-component[aria-label^="12.7cm 速射副砲"]')).toHaveCount(1)
  await purchaseAndDeploy(page)
  await expect(page.locator('.sd-root')).toHaveCount(0)
  const parts = await page.evaluate(() => JSON.parse(localStorage.getItem('battleship-freeform-designer-v1')!).design.components)
  expect(parts.filter(p => p.partId.endsWith('gun.127mm.l35')).map(p => p.barrels)).toEqual([2, 2])
  expect(parts.some(p => p.partId.endsWith('secondary.127mm.twin'))).toBe(true)
})

test('removal sound plays once per weapon removal and respects mute', async ({ page }) => {
  await page.addInitScript(() => {
    const set = AudioParam.prototype.setValueAtTime
    AudioParam.prototype.setValueAtTime = function (value, time) {
      if (value === 1430) {
        const root = document.documentElement
        root.dataset.removals = String(Number(root.dataset.removals ?? 0) + 1)
      }
      return set.call(this, value, time)
    }
  })
  await openFundedDesigner(page)
  const sounds = () => page.evaluate(() => Number(document.documentElement.dataset.removals ?? 0))
  const gun = page.locator('button.sd-hlg-component[aria-label^="10cm"]').first()
  await gun.click()
  await page.keyboard.press('Escape')
  expect(await sounds()).toBe(0)
  await gun.click()
  await page.locator('.sd-selection-delete').click()
  expect(await sounds()).toBe(1)
  await page.locator('.sd-loadout-slot-cell').nth(1).click()
  await page.getByText('全2基外す', { exact: true }).click()
  expect(await sounds()).toBe(2)
  await gun.hover()
  await page.mouse.down()
  await page.mouse.move(5, 5, { steps: 3 })
  await page.mouse.up()
  expect(await sounds()).toBe(3)
  await page.getByText('音設定', { exact: true }).click()
  await page.getByRole('checkbox', { name: 'すべての音を消す' }).check()
  await page.getByRole('button', { name: '一括操作' }).click()
  await page.getByRole('button', { name: '兵装だけ外す' }).click()
  expect(await sounds()).toBe(3)
})

test('torpedo racks share a tube count in the drawing, refit and deployed design', async ({ page }, testInfo) => {
  await openFundedDesigner(page)
  const rack = page.locator('button.sd-hlg-component[aria-label^="53.3cm"]').first()
  await rack.click()
  await page.getByRole('button', { name: '兵装設定', exact: true }).click()
  const picker = page.getByLabel('スロット2の連装数（全2基）')
  await expect(picker.locator('option')).toHaveCount(5)
  await picker.selectOption('2')
  const slot = page.locator('.sd-loadout-slot-cell').nth(1)
  await expect(slot).toContainText('2連装')
  await slot.click()
  const dialog = page.locator('dialog.sd-refit')
  await dialog.getByLabel('魚雷発射管の連装数').selectOption('5')
  await expect(dialog.locator('.sd-refit-preview')).toContainText('5連装')
  await page.screenshot({ path: testInfo.outputPath('tubes.png') })
  await dialog.getByText('現在の魚雷発射管を5連装に変更').click()
  await expect(slot).toContainText('5連装')
  await purchaseAndDeploy(page)
  await expect(page.locator('.sd-root')).toHaveCount(0)
  const counts = await page.evaluate(() => JSON.parse(localStorage.getItem('battleship-freeform-designer-v1')!).design.components
    .filter(c => c.weaponSlot === 1).map(c => c.barrels))
  expect(counts).toEqual([5, 5])
})

test('selected weapon snaps on hover, cancels with Escape and moves on click', async ({ page }, testInfo) => {
  await openFundedDesigner(page)
  const gun = page.locator('button.sd-hlg-component[aria-label^="10cm"]').first()
  const original = await gun.getAttribute('style')
  await gun.click()
  const destination = page.locator('.sd-hlg-cell--movable').last()
  await destination.hover()
  await expect(destination).toHaveAttribute('data-move-target', 'true')
  await page.screenshot({ path: testInfo.outputPath('snap.png') })
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-move-target]')).toHaveCount(0)
  await expect(gun).toHaveAttribute('style', original!)
  await gun.click()
  await destination.click()
  await expect(gun).not.toHaveAttribute('style', original!)
  await page.getByRole('button', { name: '取り消し' }).click()
  await expect(gun).toHaveAttribute('style', original!)
})

test('drawing changes every gun in the selected slot and keeps the mount selected', async ({ page }) => {
  await openFundedDesigner(page)
  const gun = page.locator('button.sd-hlg-component[aria-label^="10cm"]').first()
  await gun.click()
  await page.getByRole('button', { name: '兵装設定', exact: true }).click()
  const selector = page.getByRole('combobox', { name: 'スロット1の連装数（全2基）' })
  const first = page.locator('.sd-loadout-slot-cell').first()
  const status = page.locator('.sd-design-status')
  const before = await status.innerText()
  await selector.selectOption('3')
  await expect(gun).toHaveAttribute('aria-pressed', 'true')
  await expect(first).toContainText('3連装')
  await expect(status).not.toHaveText(before, { useInnerText: true })
  await page.getByRole('button', { name: '取り消し' }).click()
  await expect(status).toHaveText(before, { useInnerText: true })
  await expect(first).toContainText('単装')
  await page.getByRole('button', { name: '手動設計' }).click()
  // Click the turret above deck, excluding the below-deck ring from the SVG bounds.
  const turret = page.locator('.sd-blueprint-part[aria-label^="10cm"] .sd-blueprint-hitbox').first()
  const box = await turret.boundingBox()
  if (!box) throw new Error('Missing turret')
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await selector.selectOption('7')
  await expect(first).toContainText('7連装')
  await purchaseAndDeploy(page)
  await expect(page.locator('.sd-root')).toHaveCount(0)
})

test('main gun comparison previews seven barrels and deploys the refitted ship', async ({ page }) => {
  await openFundedDesigner(page)
  const first = page.locator('.sd-loadout-slot-cell').first()
  await first.click()
  const dialog = page.locator('dialog.sd-refit')
  const installed = dialog.locator('.sd-refit-installed')
  const torpedo = dialog.locator('.sd-refit-options button').filter({ hasText: '53.3cm 魚雷' }).first()
  for (const row of [installed, torpedo]) {
    for (const label of ['攻撃力', '一斉射', '射程', '装填時間', '重量']) await expect(row).toContainText(label)
  }
  await expect(installed).toContainText(/初速\s*650 m\/s/)
  await expect(torpedo).toContainText(/弾速\s*240 m\/s/)
  const barrels = dialog.getByLabel('主砲の砲身数')
  await expect(barrels.locator('option')).toHaveCount(7)
  await barrels.selectOption('7')
  await expect(dialog.locator('.sd-refit-installed')).toContainText('単装')
  await expect(dialog.locator('.sd-refit-preview')).toContainText('7連装')
  await dialog.getByText('現在の主砲を7連装に変更').click()
  await expect(first).toContainText('7連装')
  await page.getByRole('button', { name: /取り消し/ }).click()
  await expect(first).toContainText('単装')
  await page.getByRole('button', { name: /やり直し/ }).click()
  await expect(first).toContainText('7連装')
  await purchaseAndDeploy(page)
  await expect(page.locator('.sd-root')).toHaveCount(0)
})

test('refit from the mounted strip replaces and removes weapons and auxiliaries directly', async ({ page }) => {
  await openDesigner(page)
  const strip = page.getByRole('region', { name: '搭載状況' })
  const first = strip.locator('.sd-loadout-slot-cell').first()
  const aux = strip.getByRole('list', { name: '補助兵装一覧' })
  const dialog = page.locator('dialog.sd-refit')
  const slotBox = (await first.boundingBox())!
  expect((await aux.boundingBox())!.y).toBeGreaterThanOrEqual(slotBox.y + slotBox.height)
  await first.click()
  await dialog.getByRole('button', { name: /20mm/ }).click()
  await expect(first).toHaveAccessibleName(/20mm/)
  await expect(first).toContainText('×2')
  await first.click()
  await dialog.getByText('1基外す').click()
  await expect(first).toContainText('×1')
  await page.getByRole('button', { name: /取り消し/ }).click()
  await expect(first).toContainText('×2')
  await first.click()
  await dialog.getByText('全2基外す').click()
  await expect(first).toContainText('空')
  await first.click()
  await dialog.getByRole('button', { name: /10cm/ }).click()
  await expect(first).toContainText('×1')
  await page.getByRole('button', { name: /取り消し/ }).click()
  await expect(first).toContainText('空')
  const eighth = aux.getByRole('button').nth(7)
  await eighth.click()
  await expect(dialog).toHaveAccessibleName('補助兵装スロット8')
  await dialog.getByRole('button', { name: /射撃管制レーダー/ }).click()
  await expect(eighth).toHaveAccessibleName(/スロット8 射撃管制レーダー/)
  await expect(aux.getByRole('button').first()).toHaveAccessibleName('補助兵装スロット1 空')
  await eighth.click()
  await dialog.getByText('1基外す').click()
  await expect(aux.getByRole('button', { name: /^補助兵装スロット[1-8] 空$/ })).toHaveCount(8)
  await page.getByRole('button', { name: '取り消し' }).click()
  await expect(eighth).toHaveAccessibleName(/スロット8 射撃管制レーダー/)
  await page.getByRole('button', { name: '設計図管理' }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await openDesigner(page)
  await expect(eighth).toHaveAccessibleName(/スロット8 射撃管制レーダー/)
})

test('all prototypes start with light machinery and both developed 30-caliber guns', async ({ page }) => {
  await openDesigner(page, 'battleship')
  await page.getByRole('button', { name: '手動設計' }).click()
  const installed = () => page.locator('button.sd-hlg-component').evaluateAll(nodes =>
    nodes.map(node => node.getAttribute('aria-label')!.split('、')[0]).sort())
  for (const [hull, torpedoes, machineguns] of [
    ['hull.destroyer.basic', 2, 4], ['hull.cruiser.player', 2, 6], ['hull.battleship.basic', 1, 8],
  ] as const) {
    await page.getByLabel('艦船選択').selectOption(hull)
    await page.getByRole('button', { name: '兵装設計', exact: true }).click()
    expect(await installed(), hull).toEqual([
      ...(hull === 'hull.destroyer.basic' ? ['爆雷投射機'] : []),
      '小型煙突I', '小型艦橋', '10cm 30口径砲', '10cm 30口径砲', '12.7cm 30口径砲',
      ...Array(torpedoes).fill('53.3cm 魚雷'), ...Array(machineguns).fill('20mm 機銃'),
    ].sort())
    await page.getByRole('button', { name: '機関設計' }).click()
    expect(await installed(), hull).toEqual(['タービンI', 'ボイラーI'])
    await page.locator('.sd-installed-engines button', { hasText: '小型煙突I' }).click()
    expect(await installed(), hull).toEqual(['小型煙突I', '小型艦橋'])
    await expect(page.locator('.sd-btn-deploy')).toHaveText('出撃')
  }
})

test('quick design separates installed machinery from deck weapon selection', async ({ page }) => {
  await openDesigner(page)
  const picker = page.getByRole('combobox', { name: '部品選択' })
  await expect(picker.locator('option').filter({ hasText: 'タービン' })).toHaveCount(0)
  await page.getByRole('button', { name: '機関設計' }).click()
  await page.locator('.sd-installed-engines button', { hasText: 'タービン' }).click()
  await expect(page.locator('.sd-hlg-component--selected')).toHaveAccessibleName(/タービン/)
  await expect(page.locator('.sd-loadout-slot-cell[aria-pressed=true]')).toHaveCount(0)
  await page.getByRole('button', { name: '兵装設計' }).click()
  await expect(page.locator('.sd-drawing-caption').last()).toContainText('上面・上部構造')
  await picker.selectOption({ index: 1 })
  await expect(page.locator('.sd-loadout-slot-cell[aria-pressed=true]')).toHaveCount(1)
})

test('old starter destroyer loads and deploys without the unresearched bow launcher', async ({ page }) => {
  await openDesigner(page)
  const manage = page.getByRole('button', { name: '設計図管理', exact: true })
  await manage.click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.evaluate(() => {
    const key = 'battleship-freeform-designer-v1'
    const saved = JSON.parse(localStorage.getItem(key)!)
    saved.design.components.push({ partId: 'part.weapon.weapon.torpedo.asw.depth', instanceId: 'former-bow',
      category: 'weapon', cell: { c: 6, r: 4 }, rotation: 0, weaponSlot: 5, barrels: 1, mountHeight: 0 })
    localStorage.setItem(key, JSON.stringify(saved))
  })
  await openDesigner(page)
  await expect(page.locator('.sd-loadout-slot-cell--filled')).toHaveCount(5)
  await expect(page.locator('button.sd-hlg-component[aria-label^="噴進爆雷砲"]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '兵装スロット5 爆雷投射機' })).toBeVisible()
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await expect(page.locator('.sd-root')).toHaveCount(0)
})

test('quick design refits locked torpedoes from the warning and supports undo', async ({ page }) => {
  await openDesigner(page)
  const manage = page.getByRole('button', { name: '設計図管理', exact: true })
  await manage.click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  // Simulate a blueprint saved before the heavy torpedo required research.
  await page.evaluate(() => {
    const key = 'battleship-freeform-designer-v1'
    const raw = localStorage.getItem(key)
    if (!raw) throw new Error('Missing blueprint')
    const saved = JSON.parse(raw)
    for (const part of saved.design.components) {
      if (part.partId === 'part.weapon.weapon.torpedo.533mm.basic') part.partId = 'part.weapon.weapon.torpedo.610mm.dd'
    }
    localStorage.setItem(key, JSON.stringify(saved))
  })
  await manage.click()
  await page.getByRole('button', { name: '読込', exact: true }).click()

  const warning = page.locator('.sd-quick-ready')
  const deploy = page.locator('.sd-btn-deploy')
  await expect(deploy).toHaveText('要修正')
  await expect(warning).toContainText('61cm 重魚雷')
  await warning.getByRole('button', { name: 'スロット2を換装' }).click()
  const dialog = page.locator('dialog.sd-refit')
  await expect(dialog.locator('.sd-refit-installed')).toContainText('61cm 重魚雷')
  await dialog.getByRole('button', { name: /53\.3cm 魚雷/ }).click()
  await expect(page.getByRole('button', { name: '兵装スロット2 53.3cm 魚雷' })).toContainText('×2')
  await expect(deploy).toHaveText('出撃')
  await page.getByRole('button', { name: '取り消し' }).click()
  await expect(page.getByRole('button', { name: '兵装スロット2 61cm 重魚雷' })).toContainText('×2')
  await expect(warning).toContainText('61cm 重魚雷')
  await expect(deploy).toHaveText('要修正')
})

test('quick design equips a contact mine before the submarine stage and deploys it', async ({ page }) => {
  await page.addInitScript(() => {
    const draw = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (text === '[6] 機雷') this.canvas.dataset.mineSlot = '6'
      if (text === '[5] 爆雷' || text === '[6] 爆雷') this.canvas.dataset['depth' + text[1]] = 'ready'
      return draw.call(this, text, x, y, maxWidth)
    }
  })
  await openFundedDesigner(page)
  await page.getByRole('button', { name: '触発機雷を1基追加' }).click()
  await expect(page.getByRole('button', { name: '兵装スロット6 触発機雷敷設魚雷' })).toBeVisible()
  await purchaseAndDeploy(page)
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  await page.keyboard.press('Space')
  await expect(page.locator('#game-canvas')).toHaveAttribute('data-mine-slot', '6', { timeout: 15000 })
  await expect(page.locator('#game-canvas')).toHaveAttribute('data-depth5', 'ready')
})

test('quick design starts ready and a single undo removes only the added gun', async ({ page }) => {
  await openFundedDesigner(page)
  await expect(page.getByText('✓ このまま出撃できます')).toBeVisible()
  const mounts = page.locator('button.sd-hlg-component--weapon')
  const slots = page.locator('.sd-loadout-slot-cell--filled')
  await expect(slots).toHaveCount(5)
  for (const [index, [name, count]] of [
    ['10cm 30口径砲', 2], ['53.3cm 魚雷', 2], ['20mm 機銃', 4], ['12.7cm 30口径砲', 1],
    ['爆雷投射機', 1],
  ].entries()) {
    await expect(slots.nth(index)).toHaveAccessibleName('兵装スロット' + (index + 1) + ' ' + name)
    await expect(slots.nth(index)).toContainText('×' + count)
  }
  await expect(mounts).toHaveCount(10)
  await expect(mounts.and(page.locator('[aria-label*="ミサイル"]'))).toHaveCount(0)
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
  await purchaseAndDeploy(page)
  await expect(page.locator('.sd-root')).toHaveCount(0)
})

test('manual design explains unavailable locations and offers valid ones at a higher mount', async ({ page }) => {
  await openDesigner(page)
  await page.getByRole('button', { name: '手動設計' }).click()
  await page.getByRole('searchbox').fill('12.7cm HE')
  await expect(page.locator('button.sd-hlg-part')).toHaveCount(0)
  await page.getByRole('searchbox').fill('10cm 30口径砲')
  const starter = page.locator('button.sd-hlg-part').first()
  await starter.click()
  // The shorter starter has room for additional deck-level mounts.
  const suggested = page.getByRole('button', { name: '候補に置く' })
  for (let i = 0; i < 24 && await suggested.isVisible(); i++) {
    await suggested.click()
    await starter.click()
  }
  await expect(page.locator('.sd-placing')).toContainText('砲台高を変更')
  // With the deck filled, the next starter gun needs to clear the raised battery.
  const height = page.getByLabel('新規砲台高')
  for (const level of ['2', '4']) {
    await height.selectOption(level)
    await expect(suggested).toHaveCount(0)
  }
  await height.selectOption('6')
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
  await page.getByRole('button', { name: '機関設計' }).click()
  await filter.selectOption('boiler')
  await expect(page.getByRole('button', { name: '機関設計' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.sd-hlg-part-group-title')).toHaveCount(1)
  await page.getByRole('button', { name: '兵装設計' }).click()
  await filter.selectOption('weapon')
  await page.getByRole('searchbox').fill('10cm 30口径砲')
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
    credits: 3900, levels: { hull: 5 },
  })))
  const openTree = async () => {
    await openPort(page)
    await page.locator('[data-panel="tech"]').click()
    await page.getByRole('button', { name: '基礎研究' }).click()
  }
  await openTree()
  const tree = page.locator('.sd-tech')
  const main = tree.locator('[data-specialty="main-shell"]')
  const secondary = tree.locator('[data-specialty="secondary-shell"]')
  const guns = tree.locator('[data-research="guns"]')
  const progress = await tree.locator('[data-level="2"]').boundingBox()
  const center = await tree.locator('[data-level="3"]').boundingBox()
  const left = await main.boundingBox()
  const right = await secondary.boundingBox()
  if (!progress || !left || !center || !right) throw new Error('Missing research nodes')
  expect(progress.y + progress.height).toBeLessThan(left.y)
  expect(left.y).toBe(right.y)
  expect(center.y).toBe(left.y)
  expect(left.x + left.width).toBeLessThan(center.x)
  expect(center.x + center.width).toBeLessThan(right.x)
  await expect(tree.locator('[data-level="2"]')).toBeDisabled()
  await tree.getByRole('button', { name: '耐久 Lv.5' }).click()
  await expect(tree.locator('[data-level="5"]')).toContainText('防空速射砲')
  await expect(tree.locator('[data-research="hull"]')).toBeDisabled()
  await expect(tree.locator('[data-research="hull"]')).toContainText('最大レベル')
  await expect(tree.locator('[data-specialty="bulkheads"]')).toBeEnabled()
  await tree.getByRole('button', { name: '砲撃 Lv.0' }).click()
  await guns.click()
  await expect(main).toBeDisabled()
  await expect(guns).toContainText('+10% → +20%')
  await guns.click()
  await expect(tree.locator('[data-level="3"]')).toBeEnabled()
  await expect(tree.locator('[data-level="4"]')).toBeDisabled()
  await main.click()
  await expect(main).toBeDisabled()
  await secondary.click()
  await expect(page.locator('.sd-campaign[open] header strong')).toHaveText('0')
  await openTree()
  await expect(main).toContainText('開発済')
  await expect(secondary).toContainText('開発済')
  await expect(guns).toContainText('あと 2,200')
  await tree.getByRole('button', { name: '装填 Lv.0' }).click()
  await expect(tree.locator('[data-level="5"]')).toContainText('連射レーザー')
  await expect(tree.locator('[data-specialty="missile-loader"]')).toBeDisabled()
  expect(await tree.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
})

test('ship research requires cruiser first and persists both classes across reloads', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({ credits: 4400, unlocked: 7 })))
  await openDesigner(page)
  const picker = page.getByRole('combobox', { name: '艦船選択' })
  await expect(picker.locator('option[value="cruiser"]')).toHaveJSProperty('disabled', true)
  await expect(picker.locator('option[value="battleship"]')).toHaveJSProperty('disabled', true)
  await returnToPort(page)
  await page.locator('[data-panel="tech"]').click()
  await page.getByRole('button', { name: '艦種開発' }).click()
  await expect(page.getByRole('button', { name: /戦艦を開発/ })).toBeDisabled()
  await page.getByRole('button', { name: /^巡洋艦を開発/ }).click()
  await expect(page.locator('.sd-campaign[open] header strong')).toHaveText('3,200')
  await returnToPort(page)
  await enterDesigner(page)
  await picker.selectOption('hull.cruiser.player')
  await expect(page.locator('.sd-design-status')).toContainText('巡洋艦 原型')
  await expect(picker.locator('option[value="battleship"]')).toHaveJSProperty('disabled', true)
  await returnToPort(page)
  await page.locator('[data-panel="tech"]').click()
  await page.getByRole('button', { name: '艦種開発' }).click()
  await page.getByRole('button', { name: /戦艦を開発/ }).click()
  await expect(page.locator('.sd-campaign[open] header strong')).toHaveText('0')
  await openDesigner(page)
  for (const id of ['hull.destroyer.basic', 'hull.cruiser.player', 'hull.battleship.basic']) {
    await expect(picker.locator(`option[value="${id}"]`)).toHaveJSProperty('disabled', false)
  }
  await picker.selectOption('hull.battleship.basic')
  await expect(page.locator('.sd-design-status')).toContainText('戦艦 原型')
  await expect(page.locator('.sd-btn-deploy')).toHaveText('出撃')
})

// The starter destroyer has 10 weapons (including the stern depth charge) and 4 other parts.
test('legacy hulls remain selectable and preserve drafts without new hull level purchases', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({ credits: 1000, hullLevels: { destroyer: 3 } })))
  await openDesigner(page)
  await page.getByRole('button', { name: '主砲を1基追加' }).click()
  const status = page.locator('.sd-design-status')
  await expect(status).toContainText('15基')
  await returnToPort(page)
  await page.locator('[data-panel="tech"]').click()
  await page.getByRole('button', { name: '艦種開発' }).click()
  const standard = page.locator('[data-hull-project]')
  await expect(standard).toHaveCount(1)
  await expect(standard).toHaveAccessibleName('駆逐艦 原型 開発済')
  await expect(standard).toBeDisabled()
  await returnToPort(page)
  await enterDesigner(page)
  await expect(status).toContainText('駆逐艦 原型')
  const picker = page.getByRole('combobox', { name: '艦船選択' })
  await picker.selectOption('hull.dd.improved')
  await expect(status).toContainText('駆逐艦 II型（旧式）')
  await expect(status).toContainText('3,850t')
  await picker.selectOption('hull.dd.elite')
  await expect(status).toContainText('4,375t')
  await expect(status).toContainText('15基')
  await picker.selectOption('hull.destroyer.basic')
  await expect(status).toContainText('15基')
  await picker.selectOption('hull.dd.elite')
  await purchaseAndDeploy(page)
  await expect(page.locator('.sd-root')).toHaveCount(0)
  await openDesigner(page)
  await expect(status).toContainText('駆逐艦 III型（旧式）')
  await expect(status).toContainText('15基')
})

test('direct ship selection restores drafts and deploys the selected class', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openDesigner(page, 'battleship')
  const picker = page.getByRole('combobox', { name: '艦船選択' })
  const status = page.locator('.sd-design-status')
  await page.getByRole('button', { name: '主砲を1基追加' }).click()
  await picker.selectOption('hull.cruiser.player')
  await expect(status).toContainText('巡洋艦 原型')
  await picker.selectOption('hull.destroyer.basic')
  await expect(status).toContainText('15基')
  await picker.selectOption('hull.battleship.basic')
  await expect(status).toContainText('戦艦 原型')
  await page.locator('.sd-btn-deploy').click()
  await expect(page.locator('.sd-root')).toHaveCount(0)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('battleship-freeform-designer-v1')!).design.shipClass)).toBe('battleship')
})

const bridgeButton = (page: Page, id: string) => page.locator(`[data-develop="part.bridge.${id}"]`)
const auxButton = (page: Page, id: string) => page.locator(`[data-develop="part.aux.${id}"]`)

test('research branches open from guns and bridges and retain individual rewards on reload', async ({ page }) => {
  await page.goto('/')
  // Leave enough credits to distinguish a locked model from an unaffordable one after reload.
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({ credits: 490 })))
  const open = async () => {
    await openPort(page)
    await page.locator('[data-panel="tech"]').click()
    await expect(page.locator('.dock-transition')).toHaveCount(0)
  }
  await open()
  const project = (id: number) => page.locator(`[data-project="artillery-${id}"]`)
  const boxes = await Promise.all([1, 2, 3, 4, 5].map(id => project(id).boundingBox()))
  for (const [from, to] of [[0, 1], [1, 2], [2, 4]] as const) {
    expect(boxes[from]!.x + boxes[from]!.width).toBeLessThan(boxes[to]!.x)
  }
  expect(boxes[0]!.x + boxes[0]!.width).toBeLessThan(boxes[3]!.x)
  const reward = (id: string) => page.locator(`[data-reward="artillery-${id}"]`)
  const buy = (id: string) => page.locator(`[data-develop="artillery-${id}@${id.startsWith('4.') ? 'length' : 'bore'}"]`)
  const dim = 'rgb(5, 15, 23)'
  await expect(reward('4.1')).not.toHaveCSS('background-color', dim)
  await expect(reward('1.1')).not.toHaveCSS('background-color', dim)
  await expect(reward('4.1')).toContainText('12.7cm 35口径砲')
  await expect(reward('4.1')).toContainText('1301')
  await expect(page.getByRole('combobox', { name: /直径を固定|砲身長を固定/ })).toHaveCount(0)
  await expect(reward('3.2')).toContainText('46cm 30口径砲')
  await expect(reward('4.7')).toContainText('12.7cm 65口径砲')
  await reward('4.1').press('Enter')
  await expect(page.locator('.sd-lab-info li').first()).toContainText('35口径')
  await expect(page.locator('.sd-lab-info li').first()).toContainText('爆風半径')
  await expect(reward('1.1')).toHaveAttribute('data-state', 'done')
  await expect(buy('1.1')).toContainText('開発済')
  await expect(buy('1.1')).toBeDisabled()
  await expect(buy('1.2')).toBeEnabled()
  await expect(buy('4.1')).toBeEnabled()
  await reward('1.1').press('Enter')
  await expect(page.locator('.sd-campaign-summary strong')).toHaveText('490')
  await page.getByRole('button', { name: /副砲・防空へ/ }).click()
  const comparison = page.getByRole('region', { name: '副砲・防空の性能比較' })
  const firstDefense = comparison.locator('[data-develop="part.weapon.weapon.secondary.100mm.cl"]')
  const next = comparison.locator('[data-develop="part.weapon.weapon.secondary.127mm.twin"]')
  await expect(comparison.locator('h4')).toHaveCount(4)
  await expect(comparison.locator('.sd-national-row').first()).toContainText('攻撃力')
  await expect(firstDefense).toHaveAccessibleName(/^Ⅰ /)
  await expect(next).toHaveAccessibleName(/^Ⅱ /)
  await expect(next).toBeDisabled()
  const secondCard = comparison.locator('.sd-national-row:has([data-develop="part.weapon.weapon.secondary.127mm.twin"])')
  await expect(secondCard).toHaveCSS('background-color', dim)
  await firstDefense.click()
  await expect(secondCard).not.toHaveCSS('background-color', dim)
  await expect(comparison.locator('.sd-national-row').first()).not.toHaveCSS('background-color', dim)
  await expect(next).toBeEnabled()
  await page.getByRole('button', { name: /機関砲・防空/ }).click()
  await expect(comparison.locator('.sd-model-mark').last()).toHaveText('Ⅶ')
  await page.getByRole('button', { name: /特殊投射・囮/ }).click()
  await expect(comparison.locator('h4').last()).toHaveText('囮発射機')
  await page.locator('button[data-family="artillery"]').click()
  await buy('1.2').click()
  await expect(project(2)).toHaveAttribute('data-locked', 'false')
  await expect(reward('1.3')).toHaveAttribute('data-state', 'ready')
  await expect(page.locator('button[data-family="torpedo"]')).not.toContainText('未解放')
  await page.locator('button[data-family="torpedo"]').click()
  const torpedoes = page.getByRole('region', { name: '魚雷の性能比較' })
  await expect(torpedoes.locator('h4')).toHaveText(['通常魚雷', '酸素魚雷', '誘導魚雷'])
  await expect(torpedoes.locator('.sd-model-mark').last()).toHaveText('Ⅹ')
  const oxygen = torpedoes.getByRole('button', { name: /^Ⅰ 32.4cm 酸素魚雷/ })
  await expect(oxygen).toBeDisabled()
  await torpedoes.getByRole('button', { name: /^Ⅰ 56cm 魚雷/ }).click()
  await expect(oxygen).toBeEnabled()
  await expect(torpedoes.getByRole('button', { name: /^Ⅰ 32.4cm 誘導魚雷/ })).toBeEnabled()
  await page.getByRole('button', { name: /特殊・機雷/ }).click()
  await expect(torpedoes.locator('h4')).toHaveText(['特殊魚雷', '機雷'])
  await page.setViewportSize({ width: 375, height: 812 })
  await page.locator('button[data-family="systems"]').click()
  await page.locator('[data-bridge-tab="aux"]').click()
  await expect(auxButton(page, 'sonar')).toBeDisabled()
  await expect(auxButton(page, 'radio-sight.mk1')).toBeDisabled()
  await page.locator('[data-reward="systems-1.2"]').click()
  const first = bridgeButton(page, 'dd.front.jp')
  const second = bridgeButton(page, 'dd.front.jp.mk2')
  await expect(second).toBeDisabled()
  await first.click()
  await expect(first).toBeDisabled()
  await expect(bridgeButton(page, 'dd.front.us.mk2')).toBeDisabled()
  await second.click()
  await page.locator('[data-bridge-tab="aux"]').click()
  await expect(auxButton(page, 'sonar')).toBeEnabled()
  await expect(auxButton(page, 'radio-sight.mk2')).toBeDisabled()
  await auxButton(page, 'radio-sight.mk1').click()
  await expect(page.locator('.sd-campaign-summary strong')).toHaveText('100')
  await open()
  await expect(reward('1.1')).toHaveAttribute('data-state', 'done')
  await expect(reward('1.3')).toHaveAttribute('data-state', 'short')
  await expect(reward('1.3')).toHaveCSS('background-color', dim)
  await page.locator('button[data-family="systems"]').click()
  await expect(first).toBeDisabled()
  await expect(second).toBeDisabled()
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('battleship-campaign-v1')!).equipment)
  expect(saved).toEqual(expect.arrayContaining(['part.weapon.weapon.torpedo.560mm.standard', 'part.weapon.weapon.secondary.100mm.cl', 'part.bridge.dd.front.jp', 'part.bridge.dd.front.jp.mk2', 'part.aux.radio-sight.mk1']))
  await page.locator('[data-bridge-tab="aux"]').click()
  await expect(auxButton(page, 'radio-sight.mk1')).toBeDisabled()
  await expect(auxButton(page, 'radio-sight.mk2')).toBeEnabled()
  await expect(auxButton(page, 'radio-sight.mk3')).toBeDisabled()
  await expect(auxButton(page, 'sonar')).toBeEnabled()
  await expect(auxButton(page, 'sonar.mk2')).toBeDisabled()
})

test('rear bridge and auxiliary marks unlock in order and allow refitting before sortie', async ({ page }) => {
  test.setTimeout(60000)
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({ credits: 1390 })))
  await openPort(page)
  await page.locator('[data-panel="tech"]').click()
  await page.locator('button[data-family="systems"]').click()
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  const ship = page.getByLabel('艦橋の艦種')
  await expect(ship).toHaveValue('destroyer')
  const countries = ['jp', 'us', 'uk', 'de']
  const row = (suffix: string) => Promise.all(countries.map(country =>
    bridgeButton(page, 'dd.front.' + country + suffix).boundingBox()))
  for (const [suffix, label] of [['', 'I'], ['.mk2', 'II'], ['.mk5', 'V'], ['.mkalpha', 'α']] as const) {
    const button = bridgeButton(page, 'dd.front.jp' + suffix)
    await expect(button).toHaveAccessibleName(new RegExp('前艦橋' + label + '（日）'))
    await expect(button.locator('..').locator('strong')).toHaveText('前艦橋' + label)
  }
  const first = await row('')
  const second = await row('.mk2')
  for (const [i, box] of first.entries()) {
    expect(box!.width).toBeGreaterThan(0)
    expect(box!.y).toBeCloseTo(first[0]!.y)
    if (i > 0) expect(box!.x).toBeGreaterThanOrEqual(first[i - 1]!.x + first[i - 1]!.width)
    expect(second[i]!.x).toBeCloseTo(box!.x)
    expect(second[i]!.y).toBeGreaterThanOrEqual(box!.y + box!.height)
  }
  await ship.selectOption('cruiser')
  await expect(bridgeButton(page, 'ca.front.uk')).toBeVisible()
  await expect(bridgeButton(page, 'dd.front.jp')).toBeHidden()
  await ship.selectOption('battleship')
  await expect(bridgeButton(page, 'bb.front.de')).toBeVisible()
  await ship.selectOption('destroyer')
  const rear = page.locator('[data-reward="systems-1.3"]')
  await expect(bridgeButton(page, 'dd.rear.jp')).toBeHidden()
  await rear.click()
  await expect(bridgeButton(page, 'dd.front.jp')).toBeHidden()
  await expect(bridgeButton(page, 'dd.rear.jp')).toBeDisabled()
  await page.locator('[data-reward="systems-1.2"]').click()
  await bridgeButton(page, 'dd.front.jp').click()
  await rear.click()
  for (const country of countries.slice(1)) {
    await expect(bridgeButton(page, 'dd.rear.' + country)).toBeDisabled()
  }
  await expect(bridgeButton(page, 'dd.rear.jp.mk2')).toBeDisabled()
  await expect(bridgeButton(page, 'dd.rear.jp.mkalpha')).toBeDisabled()
  await expect(bridgeButton(page, 'dd.rear.jp')).toContainText('70')
  await bridgeButton(page, 'dd.rear.jp').click()
  await expect(bridgeButton(page, 'dd.rear.jp.mk2')).toContainText('90')
  await bridgeButton(page, 'dd.rear.jp.mk2').click()
  await page.locator('[data-bridge-tab="aux"]').click()
  await expect(bridgeButton(page, 'dd.rear.jp')).toBeHidden()
  const [sonar1, sight1, sonar2, sight2] = await Promise.all(
    ['sonar', 'radio-sight.mk1', 'sonar.mk2', 'radio-sight.mk2'].map(id => auxButton(page, id).boundingBox()))
  expect(sonar1!.y).toBeCloseTo(sight1!.y)
  expect(Math.abs(sonar1!.x - sight1!.x)).toBeGreaterThanOrEqual(Math.min(sonar1!.width, sight1!.width))
  for (const [base, next] of [[sonar1, sonar2], [sight1, sight2]] as const) {
    expect(next!.x).toBeCloseTo(base!.x)
    expect(next!.y).toBeGreaterThanOrEqual(base!.y + base!.height)
  }
  await expect(auxButton(page, 'sonar.mk2')).toBeDisabled()
  await auxButton(page, 'sonar').click()
  await expect(auxButton(page, 'sonar')).toBeDisabled()
  await expect(auxButton(page, 'radio-sight.mk2')).toBeDisabled()
  await expect(auxButton(page, 'sonar.mk2')).toContainText('100')
  await auxButton(page, 'sonar.mk2').click()
  await expect(page.locator('.sd-campaign-summary strong')).toHaveText('1,000')
  await openPort(page)
  await enterDesigner(page)
  await page.getByRole('button', { name: '手動設計' }).click()
  const search = page.getByRole('searchbox')
  await search.fill('後艦橋')
  await expect(page.locator('button.sd-hlg-part')).toHaveCount(2)
  await search.fill('新型探信儀')
  const sonar = page.locator('[data-equip-aux="part.aux.sonar"]')
  const upgrade = page.locator('[data-equip-aux="part.aux.sonar.mk2"]')
  await sonar.click()
  await expect(sonar).toBeDisabled()
  await expect(upgrade).toContainText('換装')
  await upgrade.click()
  await expect(upgrade).toBeDisabled()
  await expect(sonar).toBeEnabled()
  await page.getByRole('list', { name: '補助兵装一覧' }).getByRole('button', { name: /新型探信儀/ }).click()
  await page.locator('dialog.sd-refit').getByRole('button', { name: /新型探信儀/ }).click()
  await expect(sonar).toBeDisabled()
  await expect(upgrade).toBeEnabled()
  await page.locator('#sd-tab-stats').click()
  const totals = page.getByRole('region', { name: '艦船設備の合計' })
  await expect(totals.locator('summary')).toHaveCount(16)
  await expect(totals.locator('[data-system="dispersionArea"] summary')).toContainText('散布界縮小率0% / 66%')
  const sonarStats = totals.locator('[data-system="sonar"]')
  await expect(sonarStats.locator('summary')).toContainText('水中索敵20 / 100')
  await sonarStats.locator('summary').click()
  await expect(sonarStats.locator('p')).toContainText('敵魚雷を600m以内で警告')
  await purchaseAndDeploy(page)
  await expect(page.locator('.sd-root')).toHaveCount(0)
})

test('research icons keep labels and costs readable on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await openPort(page)
  await page.locator('[data-panel="tech"]').click()
  const dialog = page.getByRole('dialog', { name: '技術開発' })
  await expect(dialog.locator('.sd-tech-mode button')).toHaveText(['設計部品', '艦種開発', '基礎研究', '改装・僚艦', 'レア装備'])
  const info = dialog.locator('.sd-project-info')
  const ownParts = info.locator(':scope > ul > li')
  await expect(info.locator('strong')).toContainText('自艦用 ' + await ownParts.count() + '種')
  await expect(info.locator('details[open]')).toHaveCount(0)
  await expect(dialog.locator('[data-develop]')).toHaveCount(20)
  await expect(dialog.locator('[data-develop]:enabled')).toHaveCount(0)
  const families = dialog.locator('.sd-project-types button')
  await expect(families).toHaveCount(9)
  await expect(families.locator('b')).toHaveText([
    '主砲', '副砲・防空', '機銃', '魚雷', '対潜', 'ミサイル', '特殊兵装', '艦船設備', '機関',
  ])
  for (const family of await families.all()) {
    await family.click()
    if (await family.getAttribute('data-family') === 'asw') {
      const grid = dialog.getByRole('region', { name: '対潜の性能比較' })
      await expect(grid.locator('h4')).toHaveText(['爆雷', '噴進爆雷', '対潜魚雷'])
      await expect(grid.locator('[data-owned=true]')).toHaveCount(1)
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      continue
    }
    if (await family.getAttribute('data-family') === 'special') {
      const grid = dialog.getByRole('region', { name: '特殊兵装の性能比較' })
      await expect(grid.locator('[data-develop]')).toHaveCount(14)
      await expect(grid.locator('[data-develop]:enabled')).toHaveCount(0)
      await expect(grid.locator('.sd-national-row').first()).toContainText('先に主砲の38.1〜41cm砲')
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      continue
    }
    if (await family.getAttribute('data-family') === 'missile') {
      const grid = dialog.getByRole('region', { name: 'ミサイルの性能比較' })
      await expect(grid.locator('[data-develop]')).toHaveCount(14)
      await expect(grid.locator('[data-develop]:enabled')).toHaveCount(0)
      await expect(grid.locator('.sd-national-row').first()).toContainText('先に主砲の20.3〜25.4cm砲')
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      continue
    }
    if (await family.getAttribute('data-family') === 'torpedo') {
      const grid = dialog.getByRole('region', { name: '魚雷の性能比較' })
      await expect(grid.locator('[data-develop]')).toHaveCount(28)
      await expect(grid.locator('[data-develop]:enabled')).toHaveCount(0)
      await expect(grid.locator('.sd-national-row').first()).toContainText('先に主砲の14cm砲')
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      continue
    }
    if (await family.getAttribute('data-family') === 'machinegun') {
      const grid = dialog.getByRole('region', { name: '機銃の性能比較' })
      await expect(grid.locator('[data-develop]')).toHaveCount(9)
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      continue
    }
    if (await family.getAttribute('data-family') === 'engine') {
      const grid = dialog.getByRole('region', { name: '機関の性能比較' })
      await expect(grid.locator('[data-develop]')).toHaveCount(24)
      await expect(grid.locator('[data-develop="part.boiler.light"]')).toContainText('開発済')
      await expect(grid.locator('[data-develop="part.turbine.light"]')).toContainText('開発済')
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      continue
    }
    if (await family.getAttribute('data-family') === 'defense') {
      const grid = dialog.getByRole('region', { name: '副砲・防空の性能比較' })
      await expect(grid.locator('h4')).toHaveCount(4)
      await expect(grid.locator('[data-develop]')).toHaveCount(22)
      await expect(grid.locator('[data-develop]:enabled')).toHaveCount(0)
      await expect(grid.locator('.sd-national-row').first()).toContainText('必要')
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      continue
    }
    if (await family.getAttribute('data-family') === 'systems') {
      await expect(dialog.locator('.sd-system-guide')).toContainText('指揮能力100で僚艦')
      await expect(dialog.getByLabel('艦橋の艦種')).toHaveValue('destroyer')
      await expect(dialog.locator('[data-reward="systems-1.2"]')).toContainText('前艦橋')
      await expect(dialog.locator('[data-reward="systems-1.3"]')).toContainText('後艦橋')
      await expect(bridgeButton(page, 'dd.front.jp')).toContainText('50')
      await expect(bridgeButton(page, 'dd.front.jp.mk2')).toBeDisabled()
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      await dialog.locator('[data-bridge-tab="aux"]').click()
      await expect(dialog.locator('.sd-system-guide')).toContainText('散布界縮小率は最も高い装置だけが有効')
      const headings = dialog.getByRole('region', { name: '補助兵装の性能比較' }).getByRole('heading')
      await expect(headings.nth(0)).toContainText(/電波照準儀.*射撃精度100で.*必中演算装置/)
      await expect(headings.nth(1)).toContainText(/新型探信儀.*水中索敵100で.*超越照準レーダー/)
      await expect(headings.nth(2)).toContainText(/発砲遅延装置.*散布界面積を66%縮小.*バースト射撃装置/)
      const delays = dialog.locator('.sd-national-row').filter({ hasText: '発砲遅延装置' })
      await expect(delays.first()).toContainText('散布界縮小率10%')
      await expect(delays.last()).toContainText('散布界縮小率66%')
      const sonarLevels = dialog.locator('.sd-national-row').filter({ hasText: '新型探信儀' })
      await expect(sonarLevels.first()).toContainText('水中索敵+20')
      await expect(sonarLevels.last()).toContainText('水中索敵+100')
      await expect(auxButton(page, 'sonar')).toContainText('80')
      await expect(auxButton(page, 'radio-sight.mk1')).toContainText('80')
      await expect(auxButton(page, 'sonar.mk2')).toBeDisabled()
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      continue
    }
    await expect(dialog.locator('[data-project] svg[aria-hidden="true"]')).toHaveCount(5)
    await expect(dialog.locator('[data-reward]:visible')).toHaveCount((await family.getAttribute('data-family')) === 'artillery' ? 20 : 15)
    if ((await family.innerText()).includes('未解放')) {
      await expect(info).toContainText('必要な研究')
      await expect(dialog.locator('[data-develop]')).toHaveCount(0)
    } else {
      await expect(dialog.locator('[data-develop="artillery-1.1@bore"]')).toContainText('開発済')
      await expect(dialog.locator('[data-develop="artillery-1.2@bore"]')).toContainText('60')
    }
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  }
  await dialog.getByRole('button', { name: '艦種開発', exact: true }).click()
  await expect(dialog.locator('.sd-hull-level svg')).toHaveCount(1)
  await dialog.getByRole('button', { name: '基礎研究', exact: true }).click()
  await expect(dialog.locator('.sd-base-tree [data-level] b')).toHaveText(['Lv.1', 'Lv.2', 'Lv.3', 'Lv.4', 'Lv.5'])
  await expect(dialog.locator('.sd-base-tree [data-specialty]')).toHaveCount(2)
  await expect(dialog.locator('.sd-tech-node svg')).toHaveCount(7)
  await expect(dialog.getByRole('button', { name: '砲撃 Lv.0', exact: true })).toBeVisible()
})

test('fleet research unlocks refits and escort selection on a narrow screen', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({ credits: 2700 })))
  await openPort(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('[data-panel="tech"]').click()
  await page.getByRole('button', { name: '改装・僚艦', exact: true }).click()
  await page.locator('[data-project="frame-2"]').click()
  await expect(page.locator('[data-develop="frame-2"]')).toBeDisabled()
  for (const id of ['frame-1', 'frame-2', 'forward-1', 'aft-1', 'support-1', 'escort-1']) {
    await page.locator('button[data-family="' + id.split('-')[0] + '"]').click()
    const action = page.locator('[data-develop="' + id + '"]')
    await action.click()
    await expect(action).toBeDisabled()
    await expect(page.locator('[data-project="' + id + '"]')).toHaveAttribute('aria-pressed', 'true')
    if (id !== 'escort-1') await page.locator('[data-refit="' + id + '"]').click()
  }
  await expect(page.locator('.sd-project-info')).toContainText('編成可能')
  const position = (id: number) => page.locator(`[data-project="escort-${id}"]`).evaluate(button => {
    const { x, y, width, bottom } = button.getBoundingClientRect()
    return { center: x + width / 2, y, bottom }
  })
  const [root, left, right, lowerLeft, lowerRight] = await Promise.all([
    position(1), position(2), position(3), position(4), position(5),
  ])
  expect(root.bottom).toBeLessThan(left.y)
  expect(root.center).toBeCloseTo((left.center + right.center) / 2, 0)
  expect(left.center).toBeLessThan(right.center)
  expect(left.y).toBe(right.y)
  expect(left.bottom).toBeLessThan(lowerLeft.y)
  expect(lowerLeft.y).toBe(lowerRight.y)
  expect(lowerLeft.center).toBe(left.center)
  expect(lowerRight.center).toBe(right.center)
  await page.setViewportSize({ width: 320, height: 568 })
  expect(await page.locator('dialog[open]').evaluate(d => d.scrollWidth <= d.clientWidth)).toBe(true)
  await returnToPort(page)
  await enterDesigner(page)
  for (const view of ['side', 'plan']) {
    const drawing = page.locator('[data-refit-view="' + view + '"]')
    await expect(drawing).toHaveAttribute('d', /M.+L/)
    await expect(drawing).toHaveAttribute('pointer-events', 'none')
  }
  await returnToPort(page)
  await page.locator('[data-panel="fleet"]').click()
  await page.locator('[data-escort="escort-1"]').click()
  await expect(page.locator('[data-remove-escort="0"]')).toContainText('直衛駆逐艦')
  await page.reload()
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('battleship-campaign-v1')!))).toMatchObject({
    credits: 0, refits: ['frame-2', 'forward-1', 'aft-1', 'support-1'], escorts: ['escort-1'],
  })
})

test('off-centre structures and auxiliary equipment without grid placement', async ({ page }) => {
  await openDesigner(page)
  await page.getByRole('button', { name: '手動設計' }).click()
  const search = page.getByRole('searchbox')
  const status = page.locator('.sd-design-status')
  const original = await status.innerText()
  const mounted = page.locator('button.sd-hlg-component')
  const count = await mounted.count()
  for (const [name, area] of [['小型煙突I', '機関設計'], ['小型艦橋', '兵装設計']] as const) {
    await page.getByRole('button', { name: area }).click()
    await search.fill(name)
    await page.locator('button.sd-hlg-part', { hasText: name }).first().click()
    await expect(page.getByLabel('左右対称配置')).toHaveCount(0)
    const rows = await page.locator('.sd-hlg-cell--valid').evaluateAll(cells =>
      [...new Set(cells.map(cell => (cell as HTMLElement).style.gridRow))])
    expect(rows.length).toBeGreaterThan(1)
  }
  await search.fill('射撃管制レーダー')
  const radar = page.locator('[data-equip-aux="part.aux.radar"]')
  await radar.click()
  await expect(page.locator('.sd-context')).toContainText('配置は不要')
  await expect(radar).toContainText('1基')
  const mountedAux = page.getByRole('list', { name: '補助兵装一覧' })
  await expect(mountedAux).toContainText('射撃管制レーダー')
  await expect(status).not.toHaveText(original)
  await expect(mounted).toHaveCount(count)
  await expect(page.locator('.sd-hlg-cell--valid')).toHaveCount(0)
  await page.getByRole('button', { name: /取り消し/ }).click()
  expect(await status.innerText()).toBe(original)
  await page.getByRole('button', { name: /やり直し/ }).click()
  await page.getByRole('button', { name: '搭載', exact: true }).click()
  await page.locator('[data-remove-aux="part.aux.radar"]').click()
  await expect(mountedAux.getByRole('button', { name: / 空$/ })).toHaveCount(8)
  expect(await status.innerText()).toBe(original)
})

test('national research lines up destroyer models across four countries below the standard hull', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openPort(page)
  await page.locator('[data-panel="tech"]').click()
  await page.getByRole('button', { name: '艦種開発', exact: true }).click()
  await expect(page.getByLabel('建造国').locator('option:checked')).toHaveText('すべての国')
  const standard = page.locator('[data-hull-project="hull.destroyer.basic"]')
  await expect(standard).toBeVisible()
  const standardBottom = await standard.evaluate(button => button.getBoundingClientRect().bottom)
  const destroyer = (country: string, model: string) =>
    page.locator(`[data-national-project="hull.national.${country}.dd.${model}"]`)
  const row = (model: string) => Promise.all(['jp', 'us', 'uk', 'de'].map(country =>
    destroyer(country, model).evaluate(button => {
      const { x, y, width, height } = button.getBoundingClientRect()
      return { x, y, width, height }
    })))
  const first = await row('1')
  const second = await row('2')
  const light = await row('light')
  await expect(page.locator('[data-national-project$=".dd.7"]')).toHaveCount(1)
  const seventh = await destroyer('uk', '7').evaluate(button => button.getBoundingClientRect().bottom)
  for (const [i, button] of first.entries()) {
    expect(button.width).toBeGreaterThan(0)
    expect(button.y).toBeGreaterThan(standardBottom)
    expect(button.y).toBeCloseTo(first[0]!.y)
    if (i > 0) expect(button.x).toBeGreaterThanOrEqual(first[i - 1]!.x + first[i - 1]!.width)
    expect(second[i]!.x).toBeCloseTo(button.x)
    expect(second[i]!.y).toBeGreaterThanOrEqual(button.y + button.height)
    expect(light[i]!.y).toBeCloseTo(light[0]!.y)
    expect(light[i]!.y).toBeGreaterThan(seventh)
  }
})

test('national research is filtered, gated and saved with the deployed design', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({ credits: 5000 })))
  await openPort(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('[data-panel="tech"]').click()
  await page.getByRole('button', { name: '艦種開発', exact: true }).click()
  await expect(page.getByRole('button', { name: '各国船体', exact: true })).toHaveCount(0)
  const branches = page.locator('button[data-ship-branch]')
  const branch = (type: string) => page.locator(`button[data-ship-branch="${type}"]`)
  await expect(branches).toHaveCount(3)
  const boxes = await branches.evaluateAll(buttons => buttons.map(button => {
    const { left, top, bottom } = button.getBoundingClientRect()
    return { type: button.dataset.shipBranch, left, top, bottom }
  }))
  expect(boxes.map(box => box.type)).toEqual(['destroyer', 'cruiser', 'battleship'])
  for (let i = 1; i < boxes.length; i++) {
    expect(boxes[i]!.left).toBeCloseTo(boxes[0]!.left)
    expect(boxes[i]!.top).toBeGreaterThanOrEqual(boxes[i - 1]!.bottom)
  }
  const standard = page.locator('[data-hull-project="hull.destroyer.basic"]')
  const project = (n: number) => page.locator('[data-national-project="hull.national.jp.dd.' + n + '"]')
  await expect(branch('destroyer')).toHaveAttribute('aria-pressed', 'true')
  await expect(standard).toBeVisible()
  await expect(project(1)).toBeVisible()
  await expect(page.getByLabel('建造国')).toHaveValue('')
  const dialog = page.locator('dialog[open]')
  expect(await dialog.evaluate(d => d.scrollWidth <= d.clientWidth)).toBe(true)
  const german = page.locator('[data-national-project="hull.national.de.dd.1"]')
  expect(await german.evaluate(button => {
    for (let el = button.parentElement; el && el.tagName !== 'DIALOG'; el = el.parentElement) {
      if (el.scrollWidth > el.clientWidth && ['auto', 'scroll'].includes(getComputedStyle(el).overflowX)) return true
    }
    return false
  })).toBe(true)
  const beforeScroll = await german.evaluate(button => button.getBoundingClientRect().left)
  await german.scrollIntoViewIfNeeded()
  await expect(german).toBeInViewport()
  expect(await german.evaluate(button => button.getBoundingClientRect().left)).toBeLessThan(beforeScroll)
  expect(await dialog.evaluate(d => d.scrollLeft)).toBe(0)
  await project(1).scrollIntoViewIfNeeded()
  await expect(project(1)).toBeInViewport()
  const family = page.getByLabel('船体の種類')
  for (const [type, name, code] of [['cruiser', '巡洋艦', 'ca'], ['battleship', '戦艦', 'bb']] as const) {
    await branch(type).click()
    await expect(branch(type)).toHaveAttribute('aria-pressed', 'true')
    await expect(standard).not.toBeVisible()
    await expect(page.getByRole('button', { name: new RegExp('^' + name + 'を開発') })).toBeVisible()
    await expect(family).toHaveValue(name)
    await expect(page.locator(`[data-national-project="hull.national.jp.${code}.1"]`)).toBeDisabled()
    await expect(project(1)).not.toBeVisible()
  }
  await branch('destroyer').click()
  await expect(standard).toBeVisible()
  await expect(family).toHaveValue('駆逐艦')
  await expect(project(2)).toBeDisabled()
  await project(1).click()
  await project(2).click()
  await expect(page.locator('.sd-campaign[open] header strong')).toHaveText('4,350')
  await page.getByLabel('建造国').selectOption('英国型')
  await family.selectOption('空母')
  await expect(branch('cruiser')).toHaveAttribute('aria-pressed', 'true')
  await expect(branch('destroyer')).toHaveAttribute('aria-pressed', 'false')
  await page.getByLabel('船体名で検索').fill('空母I(英)')
  // Substring search also matches the special carrier, but not the submarine carrier family.
  await expect(page.locator('[data-national-project]')).toHaveCount(2)
  await expect(page.locator('[data-national-project="hull.national.uk.cv.1"]')).toBeDisabled()
  await expect(page.locator('[data-national-project="hull.national.uk.cv.special.1"]')).toBeDisabled()
  expect(await page.locator('dialog[open]').evaluate(d => d.scrollWidth <= d.clientWidth)).toBe(true)
  await returnToPort(page)
  await enterDesigner(page)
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
  await openFundedDesigner(page, 'battleship')
  const picker = page.getByLabel('艦船選択')
  await picker.selectOption('hull.battleship.basic')
  await page.getByRole('button', { name: '手動設計' }).click()
  await page.getByRole('button', { name: '機関設計' }).click()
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
  await purchaseAndDeploy(page)
  await expect(page.locator('.dock-transition')).toHaveCount(0)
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

test('higher power batteries occupy more deck space', async ({ page }, testInfo) => {
  await openDesigner(page, 'battleship')
  await page.getByLabel('艦船選択').selectOption('hull.battleship.basic')
  await page.getByRole('button', { name: '設計図管理', exact: true }).click()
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
  await page.getByRole('button', { name: '設計図管理', exact: true }).click()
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
    credits: 50000, shipClass: 'battleship', hullLevels: { battleship: 3 }, equipment: ['defense-1', 'defense-2'],
  })))
  await page.setViewportSize({ width: 1800, height: 960 })
  await openDesigner(page)
  await page.getByLabel('艦船選択').selectOption('hull.bb.super')
  await page.getByRole('button', { name: 'おまかせ', exact: true }).click()
  await expect(page.locator('.sd-quick-info')).toContainText('おまかせ配置完了')
  await expect(page.locator('button.sd-hlg-component[aria-label*="パルス機銃"]')).toHaveCount(4)
  await expect(page.locator('.sd-fire-status')).toContainText('射線遮蔽なし')
  await page.screenshot({ path: testInfo.outputPath('staggered.png') })
  await purchaseAndDeploy(page)
  await expect(page.locator('.sd-root')).toHaveCount(0)
})

test('pulse gun sectors point outboard on both sides of the design', async ({ page }, testInfo) => {
  await page.addInitScript(() => localStorage.setItem('battleship-campaign-v1',
    JSON.stringify({ credits: 50000, shipClass: 'cruiser', equipment: ['defense-1', 'defense-2'] })))
  await openDesigner(page)
  await page.getByLabel('艦船選択').selectOption('hull.cruiser.player')
  await page.getByRole('button', { name: 'おまかせ', exact: true }).click()
  await page.getByRole('button', { name: '設計図管理', exact: true }).click()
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
  await page.getByRole('button', { name: '設計図管理', exact: true }).click()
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
  await purchaseAndDeploy(page)
  await expect(page.locator('.sd-root')).toHaveCount(0)
})

test('おまかせ mirrors matching launchers on the starting destroyer', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1800, height: 960 })
  await openFundedDesigner(page)
  await page.getByRole('button', { name: 'おまかせ', exact: true }).click()
  await expect(page.locator('.sd-quick-info')).toContainText('おまかせ配置完了')
  await page.screenshot({ path: testInfo.outputPath('destroyer.png') })
  const racks = page.locator('button.sd-hlg-component--weapon[aria-label^="53.3cm 魚雷"]')
  const positions = await racks.evaluateAll(nodes => nodes.map((node, index) =>
    ({ index, y: node.getBoundingClientRect().top })).sort((a, b) => a.y - b.y))
  for (const [rack, side] of [[positions[0]!, '左舷'], [positions.at(-1)!, '右舷']] as const) {
    await racks.nth(rack.index).click()
    await expect(page.locator('.sd-hlg-arc-label')).toHaveText(side + ' 86°')
    await page.screenshot({ path: testInfo.outputPath(side + '.png') })
  }
  await purchaseAndDeploy(page)
  await expect(page.locator('.sd-root')).toHaveCount(0)
  const parts = await page.evaluate(() => JSON.parse(localStorage.getItem('battleship-freeform-designer-v1')!).design.components)
  const center = parts.find(p => p.category === 'bridge').cell.c
  const launchers = parts.filter(p => p.partId.endsWith('.torpedo.533mm.basic'))
  expect(launchers.every(p => p.barrels === 3)).toBe(true)
  // Four triple racks fit in mirrored pairs with the stern depth-charge mount installed.
  expect(parts.map(p => p.partId)).toContain('part.weapon.weapon.torpedo.depth')
  expect(parts.map(p => p.partId)).not.toContain('part.weapon.weapon.torpedo.asw.depth')
  expect(launchers).toHaveLength(4)
  expect(launchers.map(p => p.rotation).sort((a, b) => a - b)).toEqual([90, 90, 270, 270])
  for (const p of launchers) {
    expect(p.cell.c).not.toBe(center)
    expect(launchers).toContainEqual(expect.objectContaining({
      partId: p.partId, barrels: p.barrels, cell: { c: 2 * center - p.cell.c, r: p.cell.r },
    }))
  }
})

test('moving the bow gun to a vacant stern mount reverses it and undo restores it', async ({ page }) => {
  await openDesigner(page)
  const guns = page.locator('button.sd-hlg-component--weapon[aria-label^="10cm 30口径砲"]')
  await expect(guns).toHaveCount(2)
  const sternGun = page.locator('button.sd-hlg-component--weapon[aria-label^="12.7cm 30口径砲"]')
  await sternGun.click()
  const stern = await sternGun.boundingBox()
  if (!stern) throw new Error('Missing stern mount')
  await page.locator('.sd-selection-delete').click()
  await guns.first().click()
  await expect(guns.first()).toHaveAttribute('aria-label', /、0度/)
  const bow = await guns.first().boundingBox()
  if (!bow) throw new Error('Missing bow mount')
  await page.mouse.move(bow.x + bow.width / 2, bow.y + bow.height / 2)
  await page.mouse.down()
  await page.mouse.move(stern.x + stern.width / 2, stern.y + stern.height / 2, { steps: 6 })
  await page.mouse.up()
  await expect(guns.first()).toHaveAttribute('aria-label', /、180度/)
  await page.getByRole('button', { name: /取り消し/ }).click()
  await expect(guns.first()).toHaveAttribute('aria-label', /、0度/)
})

test('a weapon moved off centre can be mirrored automatically or on demand', async ({ page }, testInfo) => {
  await openDesigner(page)
  const guns = page.locator('button.sd-hlg-component--weapon[aria-label^="20mm"]')
  const mirror = page.getByRole('button', { name: '反対舷に複製' })
  const toggle = page.getByLabel('左右対称配置')
  await expect(guns).toHaveCount(4)
  for (const [i, angle] of [0, 0, 180, 180].entries()) {
    await expect(guns.nth(i)).toHaveAttribute('aria-label', new RegExp('、' + angle + '度'))
  }
  await guns.nth(1).click()
  // Keep one mount for the manual mirror operation below.
  await toggle.uncheck()
  await page.locator('.sd-selection-delete').click()
  await guns.first().click()
  await expect(mirror).toBeVisible()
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
  expect(mounts.at(-1)).toMatchObject({ weaponSlot: mounts[0].weaponSlot, rotation: 0, cell: { c: 7, r: mounts[0].cell.r } })
})

test('gun warnings keep both drawings stationary when selecting and changing height', async ({ page }, testInfo) => {
  await openFundedDesigner(page, 'cruiser')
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
  await page.getByRole('button', { name: '機関設計' }).click()
  await expect(page.locator('[data-turret-ring="plan"]').first()).toBeVisible()
  await expect(page.locator('[data-turret-ring="side"]').first()).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('rings.png') })
  await page.getByRole('button', { name: '兵装設計', exact: true }).click()
  await page.locator('button.sd-hlg-component--weapon[aria-label*="砲台高4m、0度"]').click()
  await height.selectOption('2')
  await expect(page.locator('.sd-fire-warning')).toContainText('前方')
  await page.screenshot({ path: testInfo.outputPath('forward.png') })
})

test('missile research compares branches and saves individual launchers', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({
    credits: 3000, equipment: ['artillery-1.1@bore', 'artillery-1.2@bore', 'artillery-1.3@bore', 'artillery-2.1@bore'],
  })))
  const open = async () => {
    await openPort(page)
    await page.locator('[data-panel="tech"]').click()
    await page.locator('button[data-family="missile"]').click()
  }
  await open()
  const grid = page.getByRole('region', { name: 'ミサイルの性能比較' })
  const model = (key: string) => grid.locator('[data-develop="part.weapon.weapon.missile.' + key + '"]')
  await expect(grid.locator('.sd-national-row').first()).toContainText('射程')
  await expect(model('rocket.20cm')).toBeDisabled()
  await model('rocket.12cm').click()
  await expect(model('rocket.20cm')).toBeEnabled()
  await page.getByRole('button', { name: /対艦・巡航/ }).click()
  await model('antiship.dd').click()
  await model('cruiser.standard').click()
  await page.getByRole('button', { name: /垂直発射（VLS）/ }).click()
  await model('vls.ship').click()
  await open()
  await page.getByRole('button', { name: /垂直発射（VLS）/ }).click()
  await expect(model('vls.ship')).toContainText('開発済')
  await expect(model('vls.ship.ii')).toHaveAccessibleName(/^Ⅱ 対艦ミサイルVLSを開発/)
  await expect(model('vls.ship.ii')).toBeEnabled()
  await page.locator('button[data-family="asw"]').click()
  const asw = page.getByRole('region', { name: '対潜の性能比較' })
  const heavy = asw.locator('[data-develop="part.weapon.weapon.torpedo.depth.ii"]')
  const rocket = asw.locator('[data-develop="part.weapon.weapon.torpedo.asw.depth"]')
  await expect(rocket).toBeEnabled()
  await rocket.click()
  await heavy.click()
  await page.getByRole('button', { name: /対潜ロケット・ミサイル/ }).click()
  await expect(asw.locator('h4')).toHaveText(['対潜ロケット', '高速対潜ロケット', '拡散・誘導', '対潜 VLS'])
  await expect(asw.locator('[data-develop="part.weapon.weapon.missile.asw.vls"]')).toBeDisabled()
  await open()
  await page.locator('button[data-family="asw"]').click()
  await expect(heavy).toContainText('開発済')
  await expect(rocket).toContainText('開発済')
})

test('初期状態から連装機銃を開発し、三連装を解放して連装機銃で出撃できる', async ({ page }) => {
  const hudModule = page.waitForResponse(r => new URL(r.url()).pathname === '/src/game/ui/hud.ts')
  await page.addInitScript(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({ credits: 5000 })))
  await openPort(page)
  await page.locator('[data-panel="tech"]').click()
  await page.locator('button[data-family="machinegun"]').click()
  const grid = page.getByRole('region', { name: '機銃の性能比較' })
  await expect(grid.locator('[data-develop]')).toHaveCount(9)
  const twin = grid.locator('[data-develop="part.weapon.weapon.aa.machinegun.20mm.2"]')
  const triple = grid.locator('[data-develop="part.weapon.weapon.aa.machinegun.20mm.3"]')
  await expect(twin).toBeEnabled()
  await expect(triple).toBeDisabled()
  await twin.click()
  await expect(twin).toContainText('開発済')
  await expect(triple).toBeEnabled()
  await returnToPort(page)
  await enterDesigner(page)
  const aa = page.locator('.sd-loadout-slot-cell').nth(2)
  await expect(aa).toHaveAccessibleName(/20mm 機銃/)
  await aa.click()
  const dialog = page.locator('dialog.sd-refit')
  await expect(dialog.getByRole('button', { name: /20mm 三連装機銃/ })).toHaveCount(0)
  await dialog.getByRole('button', { name: /20mm 連装機銃/ }).click()
  await expect(aa).toHaveAccessibleName(/20mm 連装機銃/)
  await expect(aa).toContainText('×4')
  await page.locator('button.sd-hlg-component[aria-label^="20mm"]').first().click()
  await page.getByRole('button', { name: '兵装設定', exact: true }).click()
  const count = page.getByRole('combobox', { name: 'スロット3の連装数（全4基）' })
  await expect(count.locator('option[value="3"]')).toHaveJSProperty('disabled', true)
  await count.selectOption('1')
  await expect(aa).toHaveAccessibleName(/20mm 機銃/)
  await count.selectOption('2')
  await expect(aa).toHaveAccessibleName(/20mm 連装機銃/)
  await page.evaluate(async url => {
    const { HUD } = await import(url)
    const render = HUD.prototype.render
    HUD.prototype.render = function (state, ...args) {
      const battery = state.entities.get('ship.player').weapons.find(w => w.type === 'aa')
      document.body.dataset.aaBattery = battery?.id + ':' + battery?.mounts.map(m => m.barrels).join(',')
      return render.call(this, state, ...args)
    }
  }, (await hudModule).url())
  await purchaseAndDeploy(page)
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  await page.keyboard.press('Space')
  await expect(page.getByRole('group', { name: '戦場ズーム' })).toBeVisible()
  await expect(page.locator('body')).toHaveAttribute('data-aa-battery', 'weapon.aa.machinegun.20mm.2:2,2,2,2')
})
