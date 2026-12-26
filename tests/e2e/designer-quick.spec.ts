import { test, expect } from '@playwright/test'
import { openDesigner, openFundedDesigner, purchaseAndDeploy } from './designer-helpers'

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
