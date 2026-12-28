import type { SavedDesignerState } from '../../src/designer/types'
import { test, expect } from '@playwright/test'
import { skipOpening, openDesigner, openFundedDesigner, purchaseAndDeploy, selectHull, openPartShortcuts } from './designer-helpers'

test('all prototypes show their class batteries and shared machinery', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('battleship-campaign-v1', JSON.stringify({ shipClass: 'battleship', unlocked: 2 }))
  })
  await openDesigner(page)
  await page.getByRole('button', { name: '手動設計' }).click()
  const battleship = [['大型煙突I', '戦艦艦橋'], [...Array(3).fill('46cm 45口径砲'),
    ...Array(2).fill('15.5cm 60口径砲'), ...Array(6).fill('12.7cm 両用砲'), ...Array(8).fill('25mm 三連装機銃')]] as const
  const installed = () => page.locator('button.sd-hlg-component').evaluateAll(nodes =>
    nodes.map(node => node.getAttribute('aria-label')!.split('、')[0]).sort())
  for (const [hull, structures, weapons] of [
    ['hull.destroyer.basic', ['小型煙突I', '小型艦橋'], ['爆雷投射機', '10cm 30口径砲', '10cm 30口径砲', '12.7cm 30口径砲',
      ...Array(2).fill('53.3cm 魚雷'), ...Array(4).fill('20mm 機銃')]],
    ['hull.cruiser.player', ['大型煙突I', '大型艦橋'], [...Array(5).fill('20.3cm 50口径砲'),
      ...Array(4).fill('12.7cm 両用砲'), ...Array(4).fill('61cm 酸素魚雷'), ...Array(4).fill('25mm 連装機銃')]],
    ['hull.battleship.basic', ...battleship],
    ['hull.bb.yukimura', ...battleship],
  ] as const) {
    await selectHull(page, hull)
    await page.getByRole('button', { name: '兵装設計', exact: true }).click()
    expect(await installed(), hull).toEqual([...structures, ...weapons].sort())
    await expect(page.locator('.sd-fire-status')).toContainText('射線遮蔽なし')
    await page.getByRole('button', { name: '機関設計' }).click()
    expect(await installed(), hull).toEqual(['タービンI', 'ボイラーI'])
    await page.locator('#sd-tab-loadout').click()
    await page.locator('.sd-installed-engines button', { hasText: structures[0] }).first().click()
    expect(await installed(), hull).toEqual([...structures].sort())
    await expect(page.locator('.sd-btn-deploy')).toHaveText('出撃')
  }
})

test('quick design separates installed machinery from deck weapon selection', async ({ page }) => {
  await openDesigner(page)
  await expect(page.getByRole('combobox', { name: '部品選択' })).toHaveCount(0)
  await page.getByRole('button', { name: '機関設計' }).click()
  await expect(page.locator('.sd-installed-engines')).toHaveCount(0)
  await expect(page.locator('.sd-mounted button')).toHaveCount(16)
  await page.locator('button.sd-hlg-component--turbine').click()
  await expect(page.locator('.sd-hlg-component--selected')).toHaveAccessibleName(/タービン/)
  await expect(page.locator('.sd-loadout-slot-cell[aria-pressed=true]')).toHaveCount(0)
  await page.getByRole('button', { name: '兵装設計' }).click()
  await expect(page.locator('.sd-mounted button')).toHaveCount(16)
  await expect(page.locator('.sd-drawing-caption').last()).toContainText('上面・上部構造')
  await page.locator('button.sd-hlg-component--weapon[aria-label^="10cm"]').first().click()
  await expect(page.locator('.sd-loadout-slot-cell[aria-pressed=true]')).toHaveCount(1)
})

test('old starter destroyer loads and deploys without the unresearched bow launcher', async ({ page }) => {
  await openDesigner(page)
  const manage = page.getByRole('button', { name: '設計図管理', exact: true })
  await manage.click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.evaluate(() => {
    const key = 'battleship-freeform-designer-v1'
    const saved: SavedDesignerState = JSON.parse(localStorage.getItem(key)!)
    // Restore the v3 margins for the whole ship before adding the old bow launcher.
    saved.design.gridVersion = 3
    for (const part of saved.design.components) {
      if (part.category !== 'aux') part.cell = { c: part.cell.c - 1, r: part.cell.r - 7 }
    }
    saved.design.components.push({ partId: 'part.weapon.weapon.torpedo.asw.depth', instanceId: 'former-bow',
      category: 'weapon', cell: { c: 6, r: 4 }, rotation: 0, weaponSlot: 5, barrels: 1, mountHeight: 0 })
    localStorage.setItem(key, JSON.stringify(saved))
  })
  await openDesigner(page)
  await expect(page.locator('.sd-loadout-slot-cell--filled[aria-label^="兵装スロット"]')).toHaveCount(5)
  await expect(page.locator('button.sd-hlg-component[aria-label^="噴進爆雷砲"]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '兵装スロット5 爆雷投射機' })).toBeVisible()
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await skipOpening(page)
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
    const saved: SavedDesignerState = JSON.parse(raw)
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
  await openPartShortcuts(page)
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
  const slots = page.locator('.sd-loadout-slot-cell--filled[aria-label^="兵装スロット"]')
  await expect(slots).toHaveCount(5)
  await expect(page.locator('.sd-mounted-aux .sd-loadout-slot-cell--filled')).toHaveCount(2)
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
  await openPartShortcuts(page)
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

test('quick design shows only automatic placement and gives the drawing the panel width', async ({ page }) => {
  await openDesigner(page)
  const auto = page.getByRole('button', { name: 'おまかせ', exact: true })
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    for (const area of ['兵装設計', '機関設計']) {
      await page.getByRole('button', { name: area, exact: true }).click()
      await expect(auto).toBeInViewport()
      await expect(page.locator('.sd-quick-ready')).toBeVisible()
      await expect(page.locator('.sd-inspector, .sd-quick-choices')).toHaveCount(0)
      await expect(page.getByRole('button', { name: /を1基追加$/ })).toHaveCount(0)
      expect((await page.locator('.sd-center').boundingBox())!.width).toBeGreaterThan(width * .95)
    }
  }
  await openPartShortcuts(page)
  await expect(page.getByRole('button', { name: 'ボイラーIを1基追加' })).toBeVisible()
  await expect(auto).toHaveCount(0)
})

test('おまかせ cycles weapon combinations, equips radar and undoes the last layout', async ({ page }) => {
  await openFundedDesigner(page)
  const auto = page.getByRole('button', { name: 'おまかせ', exact: true })
  const slots = page.getByRole('button', { name: /^兵装スロット/ })
  const aux = page.getByRole('list', { name: '補助兵装一覧' })
  const layouts: string[] = []
  const modes = ['均衡', '機雷重視', '主砲重視', '対空重視', '魚雷重視']
  const mode = auto.locator('.sd-outfit-mode')
  await expect(mode).toHaveCount(0)
  for (let turn = 0; turn < 5; turn++) {
    await auto.click()
    await expect(mode).toHaveText(modes[turn]!)
    await expect(page.locator('.sd-quick-info')).toContainText(modes[turn]!)
    await expect(aux).toContainText('電波探信儀I')
    await expect(page.locator('.sd-quick-ready')).toHaveAttribute('data-ready', 'true')
    layouts.push((await slots.allTextContents()).join())
  }
  expect(new Set(layouts).size).toBe(5)
  await page.getByRole('button', { name: /取り消し/ }).click()
  expect((await slots.allTextContents()).join()).toBe(layouts[3])
  await expect(mode).toHaveText('対空重視')
  await page.getByRole('button', { name: /やり直し/ }).click()
  await expect(mode).toHaveText('魚雷重視')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(mode).toBeInViewport({ ratio: 1 })
})

test('おまかせ keeps national battleship propulsion optimized across weapon plans', async ({ page }, testInfo) => {
  const id = 'hull.national.jp.bb.1'
  await page.addInitScript(id => localStorage.setItem('battleship-campaign-v1', JSON.stringify({
    shipClass: 'battleship', nationalHulls: [id], credits: 50000,
    equipment: ['1.1', '1.2', '1.3', '2.1', '2.2', '2.3', '3.1'].map(id => 'artillery-' + id + '@bore'),
  })), id)
  await openDesigner(page)
  await selectHull(page, id)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('機関設計').click()
  await button('おまかせ').click()
  // The bow points right. The machinery planner can now use multiple rows.
  const columns = (kind: string) => page.locator('button.sd-hlg-component--' + kind)
    .evaluateAll(nodes => nodes.map(node => Number((node as HTMLElement).style.gridColumnStart)))
  const boilers = await columns('boiler')
  const turbines = await columns('turbine')
  expect(boilers.length).toBeGreaterThan(5)
  expect(turbines.length).toBeGreaterThan(0)
  expect(Math.min(...boilers)).toBeGreaterThan(Math.max(...turbines))
  const machinery = () => page.locator(['boiler', 'turbine', 'funnel', 'bridge']
    .map(kind => 'button.sd-hlg-component--' + kind).join(',')).evaluateAll(nodes =>
    nodes.map(node => [node.getAttribute('aria-label'), node.getAttribute('style')].join('|')).sort())
  const installed = await machinery()
  const stacks = page.locator('.sd-blueprint-part[aria-label="大型煙突Iを選択"]')
  const count = await stacks.count()
  expect(count).toBeGreaterThan(0)
  await button('兵装設計').click()
  for (const mode of ['均衡', '機雷重視', '主砲重視', '対空重視']) {
    await button('おまかせ').click()
    await expect(button('おまかせ')).toContainText(mode)
    await expect(page.locator('.sd-quick-ready')).toHaveAttribute('data-ready', 'true')
  }
  // 40.6 and 41 cm have equal salvo damage. The lighter 40.6 reloads faster.
  await expect(page.getByRole('button', { name: /^兵装スロット/ }).first()).toContainText('40.6cm 3連装')
  await page.screenshot({ path: testInfo.outputPath('national-bb.png') })
  const speed = () => page.locator('.sd-quick-capacity b').last().innerText()
  const armedSpeed = parseFloat(await speed())
  await button('機関設計').click()
  expect(await machinery()).toEqual(installed)
  await expect(stacks).toHaveCount(count)
  await expect(page.locator('.sd-blueprint-part[aria-label^="小型煙突"]')).toHaveCount(0)
  await button('おまかせ').click()
  const optimized = await speed()
  expect(parseFloat(optimized)).toBeGreaterThanOrEqual(armedSpeed)
  await button('おまかせ').click()
  await expect(page.locator('.sd-quick-info')).toContainText('現在の機関を維持')
  await expect(page.locator('.sd-quick-capacity b').last()).toHaveText(optimized)
})

test('機関のおまかせ selects the newest researched reactor over gas and removes funnels', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({
    shipClass: 'battleship', credits: 50000,
    equipment: ['part.gas.1', 'part.gas.2', 'part.gas.3', 'part.nuclear.1', 'part.nuclear.2'],
  })))
  await openDesigner(page)
  await selectHull(page, 'hull.battleship.basic')
  await page.getByRole('button', { name: '機関設計' }).click()
  await page.getByRole('button', { name: 'おまかせ', exact: true }).click()
  await expect(page.locator('.sd-quick-info')).toContainText('おまかせ配置完了（原子力II＋タービンI）')
  await expect(page.locator('.sd-blueprint-part[aria-label*="煙突"]')).toHaveCount(0)
  await expect(page.locator('.sd-quick-ready')).toHaveAttribute('data-ready', 'true')
})

test('おまかせ restores propulsion on the selected hull in one undoable edit', async ({ page }, testInfo) => {
  // Reuse the same module instance even when Vite adds an HMR timestamp.
  const hudModule = page.waitForResponse(r => new URL(r.url()).pathname === '/src/game/ui/hud.ts')
  await openFundedDesigner(page, 'battleship')
  const picker = page.getByLabel('艦船選択')
  await selectHull(page, 'hull.battleship.basic')
  await page.getByRole('button', { name: '手動設計' }).click()
  await page.getByRole('button', { name: '機関設計' }).click()
  await page.locator('button.sd-hlg-component--turbine').click()
  await page.locator('.sd-selection-delete').click()
  await page.getByRole('button', { name: 'かんたん設計', exact: true }).click()
  await expect(page.locator('.sd-quick-ready')).toContainText('主機がありません')
  const auto = page.getByRole('button', { name: 'おまかせ', exact: true })
  await expect(auto).toContainText('最新型優先')
  await auto.click()
  await expect(page.getByRole('button', { name: '機関設計' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.sd-quick-info')).toContainText('0.0 →')
  await expect(picker).toHaveAttribute('value', 'hull.battleship.basic')
  await expect(page.locator('.sd-quick-info')).toContainText('おまかせ配置完了')
  await expect(page.locator('.sd-quick-ready')).toHaveAttribute('data-ready', 'true')
  await page.screenshot({ path: testInfo.outputPath('auto.png') })
  await page.getByRole('button', { name: /取り消し/ }).click()
  await expect(page.locator('.sd-quick-ready')).toContainText('主機がありません')
  await page.getByRole('button', { name: /やり直し/ }).click()
  const speed = await page.locator('.sd-quick-capacity b').last().innerText()
  await page.evaluate(async url => {
    const { HUD }: typeof import('../../src/game/ui/hud') = await import(url)
    const { KNOTS_PER_UNIT } = await import('/src/game/simulation/movement.ts')
    const render = HUD.prototype.render
    HUD.prototype.render = function (state, ...args) {
      const player = state.entities.get('ship.player')
      if (player?.kind !== 'ship') throw new Error('Missing player ship')
      document.body.dataset.maxKnots = (player.maxSpeed * KNOTS_PER_UNIT).toFixed(1) + ' kt'
      return render.call(this, state, ...args)
    }
  }, (await hudModule).url())
  // No new armaments to buy when only the machinery changes.
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await skipOpening(page)
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  await expect(page.locator('.sd-root')).toHaveCount(0)
  const saved = await page.evaluate(() => (JSON.parse(localStorage.getItem('battleship-freeform-designer-v1')!) as SavedDesignerState).design)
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
  await selectHull(page, 'hull.bb.super')
  await page.getByRole('button', { name: 'おまかせ', exact: true }).click()
  await expect(page.locator('.sd-quick-info')).toContainText('おまかせ配置完了')
  await expect(page.locator('button.sd-hlg-component[aria-label*="パルス機銃"]')).toHaveCount(6)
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
  // The mirrored racks are mounted lengthwise. Their tube openings determine the sector.
  for (const [rotation, facing] of [[90, '前方'], [270, '後方']] as const) {
    const pair = racks.and(page.locator(`[aria-label*="、${rotation}度"]`))
    await expect(pair).toHaveCount(2)
    for (const rack of await pair.all()) {
      await rack.click()
      await expect(page.locator('.sd-hlg-arc-label')).toHaveText(facing + ' 86°')
    }
    await page.screenshot({ path: testInfo.outputPath(facing + '.png') })
  }
  await purchaseAndDeploy(page)
  await expect(page.locator('.sd-root')).toHaveCount(0)
  const parts = await page.evaluate(() => (JSON.parse(localStorage.getItem('battleship-freeform-designer-v1')!) as SavedDesignerState).design.components)
  const bridge = parts.find(p => p.category === 'bridge')
  if (!bridge) throw new Error('Missing bridge')
  const center = bridge.cell.c
  const guns = parts.filter(p => p.partId.includes('.gun.')).sort((a, b) => a.cell.r - b.cell.r)
  expect(guns[0]?.partId).toBe('part.weapon.weapon.gun.127mm.l30')
  expect(guns.filter(g => g.cell.r < bridge.cell.r)).toHaveLength(Math.ceil(guns.length / 2))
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
