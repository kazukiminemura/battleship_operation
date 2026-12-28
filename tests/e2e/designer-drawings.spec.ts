import type { SavedDesignerState } from '../../src/designer/types'
import { test, expect } from '@playwright/test'
import { skipOpening, openDesigner, openFundedDesigner, purchaseAndDeploy, openBattleshipWithGallery, selectHull } from './designer-helpers'

test.use({ contextOptions: { reducedMotion: 'reduce' } })

for (const [name, hull, shipClass] of [
  ['駆逐艦 原型', 'hull.destroyer.basic', undefined],
  ['軽巡洋艦 原型', 'hull.cruiser.light', 'cruiser'],
  ['重巡洋艦 原型', 'hull.cruiser.player', 'cruiser'],
  ['戦艦 原型', 'hull.battleship.basic', 'battleship'],
] as const) {
  test(`${name} elevation has a raised stern and a continuous underwater bow`, async ({ page }, testInfo) => {
    await openDesigner(page, shipClass)
    await selectHull(page, hull)
    await expect(page.locator('.sd-vp-guide')).toHaveAttribute('data-over', String(!!shipClass && hull !== 'hull.cruiser.light'))
    const vp = (await page.locator('.sd-vp-label').boundingBox())!
    const key = (await page.locator('.sd-legal-key').boundingBox())!
    expect(vp.x + vp.width <= key.x || vp.y >= key.y + key.height).toBe(true)
    await page.screenshot({ path: testInfo.outputPath('prototype.png') })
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

test('bridges, funnels and automatic AA use the weapon colour in both drawings', async ({ page }, info) => {
  await openBattleshipWithGallery(page)
  await page.screenshot({ path: info.outputPath('deck-colours.png') })
  for (const view of ['.sd-blueprint', '.sd-hull-plan-outline']) {
    for (const category of ['bridge', 'funnel', 'weapon']) {
      const outlines = page.locator(view + ' [data-outline="' + category + '"] > path:first-child')
      await expect(outlines.first()).toBeVisible()
      for (const outline of await outlines.all()) await expect(outline).toHaveCSS('stroke', 'rgb(255, 218, 66)')
    }
    const batteries = page.locator(view + ' path[data-battery="auto-aa"]')
    await expect(batteries).toHaveCount(2)
    for (const battery of await batteries.all()) {
      await expect(battery).toHaveCSS('stroke', 'rgb(255, 218, 66)')
    }
  }
})

test('battleship rejects a new turret between the two forward guns', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({
    shipClass: 'battleship', equipment: ['artillery-1', 'artillery-2', 'artillery-3', 'artillery-4'],
  })))
  await openDesigner(page)
  await selectHull(page, 'hull.battleship.basic')
  const mounts = page.locator('button.sd-hlg-component--weapon')
  await expect(mounts).toHaveCount(19)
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
  const gap = page.locator('.sd-hlg-cell[aria-label="21,72"]')
  await gap.focus()
  await expect(page.locator('.sd-hlg-placement-ghost--invalid')).toBeVisible()
  await gap.press('Enter')
  await expect(page.locator('#sd-toast')).toContainText('干渉')
  await expect(mounts).toHaveCount(19)
  const endPlacement = page.getByRole('button', { name: '配置を終了' })
  await expect(endPlacement).toHaveCount(0)
  const gun = page.locator('button.sd-hlg-part', { hasText: '46cm 超重砲' }).first()
  await gun.click()
  await forward.click()
  await expect(endPlacement).toHaveCount(0)
  await expect(forward).toHaveAttribute('aria-pressed', 'false')
  await gun.click()
  await page.locator('.sd-plan-viewport').click({ position: { x: 2, y: 2 } })
  await expect(endPlacement).toHaveCount(0)
  await expect(mounts).toHaveCount(19)
  await forward.click()
  // The manual toolbar changes the drawing scale. Compare at the same scale.
  const beforeNudge = await forward.boundingBox()
  if (!beforeNudge) throw new Error('Missing selected gun')
  await page.getByRole('button', { name: '艦首へ移動' }).click()
  await expect.poll(async () => (await forward.boundingBox())?.x ?? 0).toBeGreaterThan(beforeNudge.x)
})

test('selected weapon snaps on hover, cancels with Escape and moves on click', async ({ page }, testInfo) => {
  await openFundedDesigner(page)
  const gun = page.locator('button.sd-hlg-component[aria-label^="10cm"]').first()
  const original = await gun.getAttribute('style')
  await gun.click()
  const destination = page.locator('.sd-hlg-cell--movable').last()
  await destination.hover()
  await expect(destination).toHaveAttribute('data-move-target', 'true')
  await expect(gun).toHaveCSS('opacity', '0')
  await expect(page.locator('.sd-move-ghost').first()).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('snap.png') })
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-move-target]')).toHaveCount(0)
  await expect(gun).toHaveCSS('opacity', '1')
  await expect(gun).toHaveAttribute('style', original!)
  await gun.click()
  await destination.click()
  await expect(gun).not.toHaveAttribute('style', original!)
  await expect(page.locator('.sd-hlg-cell--movable, .sd-hlg-component--selected, .sd-selection-actions')).toHaveCount(0)
  await expect(page.locator('.sd-loadout-slot-cell--selected')).toHaveCount(0)
  await page.getByRole('button', { name: '取り消し' }).click()
  await expect(gun).toHaveAttribute('style', original!)
})

test('off-centre structures and auxiliary equipment without grid placement', async ({ page }) => {
  await openDesigner(page)
  await page.getByRole('button', { name: /補助兵装スロット2 電波探信儀I/ }).click()
  await page.getByRole('dialog').getByText('1基外す').click()
  await page.getByRole('button', { name: '手動設計' }).click()
  const search = page.getByRole('searchbox')
  const status = page.locator('.sd-design-status')
  const original = await status.innerText()
  const mounted = page.locator('button.sd-hlg-component')
  const count = await mounted.count()
  for (const [name, area] of [['小型煙突I', '機関設計'], ['小型艦橋', '兵装設計']] as const) {
    await page.getByRole('button', { name: area }).click()
    if (name === '小型艦橋') {
      await page.locator('button.sd-hlg-component--bridge').click()
      await page.getByRole('button', { name: '削除', exact: true }).click()
    }
    await search.fill(name)
    await page.locator('button.sd-hlg-part', { hasText: name }).first().click()
    await expect(page.getByLabel('左右対称配置')).toHaveCount(0)
    const rows = await page.locator('.sd-hlg-cell--valid').evaluateAll(cells =>
      [...new Set(cells.map(cell => (cell as HTMLElement).style.gridRow))])
    expect(rows.length).toBeGreaterThan(1)
  }
  await page.getByRole('button', { name: '取り消し', exact: true }).click()
  await search.fill('電波探信儀')
  const radar = page.locator('[data-equip-aux="part.aux.radar"]')
  await radar.click()
  await expect(page.locator('.sd-context')).toContainText('配置は不要')
  await expect(radar).toContainText('1基')
  const mountedAux = page.getByRole('list', { name: '補助兵装一覧' })
  await expect(mountedAux).toContainText('電波探信儀I')
  await expect(status).not.toHaveText(original)
  await expect(mounted).toHaveCount(count)
  await expect(page.locator('.sd-hlg-cell--valid')).toHaveCount(0)
  await page.getByRole('button', { name: /取り消し/ }).click()
  expect(await status.innerText()).toBe(original)
  await page.getByRole('button', { name: /やり直し/ }).click()
  await page.getByRole('button', { name: '搭載', exact: true }).click()
  await page.locator('[data-remove-aux="part.aux.radar"]').click()
  await expect(mountedAux.getByRole('button', { name: / 空$/ })).toHaveCount(7)
  expect(await status.innerText()).toBe(original)
})

test('higher power batteries occupy more deck space from pulse laser to gravity gun to wave cannon', async ({ page }, testInfo) => {
  await openDesigner(page, 'battleship')
  await selectHull(page, 'hull.battleship.basic')
  await page.getByRole('button', { name: '設計図管理', exact: true }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.evaluate(() => {
    const key = 'battleship-freeform-designer-v1'
    const saved: SavedDesignerState = JSON.parse(localStorage.getItem(key)!)
    const guns = saved.design.components.filter(p => p.partId.includes('.gun.'))
    // The railguns and gravity gun now share the same 80 cm footprint.
    saved.design.components = ['laser', 'gravity', 'wave'].map((id, i) => {
      const gun = guns[i]
      if (!gun) throw new Error('Missing gun ' + i)
      return {
        ...gun, partId: 'part.weapon.weapon.gun.' + id, cell: { c: gun.cell.c, r: 40 + i * 55 },
        rotation: 0, mountHeight: 0, barrels: 1,
      }
    })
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

test('pulse gun sectors point outboard on both sides of the design', async ({ page }, testInfo) => {
  await page.addInitScript(() => localStorage.setItem('battleship-campaign-v1',
    JSON.stringify({ credits: 50000, shipClass: 'cruiser', equipment: ['defense-1', 'defense-2'] })))
  await openDesigner(page)
  await selectHull(page, 'hull.cruiser.player')
  await page.getByRole('button', { name: 'おまかせ', exact: true }).click()
  await page.getByRole('button', { name: '設計図管理', exact: true }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.evaluate(() => {
    const key = 'battleship-freeform-designer-v1'
    const saved: SavedDesignerState = JSON.parse(localStorage.getItem(key)!)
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
  await expect(right).toHaveCount(0)
  await guns.first().click()
  await right.click()
  await guns.first().click()
  await expect(mirror).toHaveCount(0)
  await toggle.check()
  const left = page.getByRole('button', { name: '左舷へ移動' })
  await left.click()
  await expect(guns).toHaveCount(4)
  await expect(mirror).toHaveCount(0)
  await page.getByRole('button', { name: /取り消し/ }).click()
  await expect(guns).toHaveCount(3)
  await guns.first().click()
  const portCell = page.locator('.sd-hlg-cell--movable[aria-label^="6,"]').last()
  await guns.first().dragTo(portCell)
  await expect(guns).toHaveCount(4)
  await expect(page.locator('.sd-selection-actions')).toHaveCount(0)
  await page.getByRole('button', { name: /取り消し/ }).click()
  await expect(guns).toHaveCount(3)
  await guns.first().click()
  await toggle.uncheck()
  await left.click()
  await expect(guns).toHaveCount(3)
  await guns.first().click()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(mirror).toBeInViewport()
  await page.screenshot({ path: testInfo.outputPath('mirror-mobile.png') })
  await mirror.click()
  await expect(guns).toHaveCount(4)
  await expect(mirror).toHaveCount(0)
  await page.locator('.sd-btn-deploy').click()
  await skipOpening(page)
  await expect(page.locator('.sd-root')).toHaveCount(0)
  const saved = await page.evaluate(() => (JSON.parse(localStorage.getItem('battleship-freeform-designer-v1')!) as SavedDesignerState).design)
  const mounts = saved.components.filter(c => c.partId.endsWith('aa.20mm.dd'))
  const first = mounts[0]
  if (!first) throw new Error('Missing source mount')
  expect(mounts.at(-1)).toMatchObject({ weaponSlot: first.weaponSlot, rotation: 0, cell: { c: 8, r: first.cell.r } })
})

test('gun warnings keep both drawings stationary when selecting and changing height', async ({ page }, testInfo) => {
  await openFundedDesigner(page, 'cruiser')
  await selectHull(page, 'hull.cruiser.player')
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
  await expect(page.getByRole('button', { name: '出撃', exact: true })).toHaveAttribute('data-ready', 'true')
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

test('change a blocked gun bearing directly from the expanded plan', async ({ page }, info) => {
  await openFundedDesigner(page, 'cruiser')
  await selectHull(page, 'hull.cruiser.player')
  await page.getByRole('button', { name: 'おまかせ', exact: true }).click()
  await page.locator('button.sd-hlg-component--weapon[aria-label*="砲台高2m、180度"]').click()
  await page.getByLabel('選択砲台の高さ').selectOption('0')
  await expect(page.locator('.sd-blueprint-part').last()).toHaveAttribute('data-selected', 'true')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '上面拡大' }).click()
  await expect(page.locator('.sd-fire-warning')).toContainText('後方')
  const bearing = page.getByRole('group', { name: '射線変更' })
  const auto = page.getByRole('button', { name: '砲台高を自動調整' })
  await auto.click()
  await expect(page.locator('.sd-fire-warning')).toHaveCount(0)
  await expect(auto).toHaveCount(0)
  await page.getByRole('button', { name: '取り消し', exact: true }).click()
  await expect(bearing.getByLabel('遮蔽砲の高さ')).toHaveValue('0')
  await bearing.getByRole('button', { name: '砲台を2m上げる' }).click()
  await expect(bearing.getByLabel('選択砲台の高さ')).toHaveValue('2')
  await expect(page.locator('.sd-fire-warning')).toHaveCount(0)
  await bearing.getByRole('button', { name: '砲台を2m下げる' }).click()
  await expect(page.locator('.sd-fire-warning')).toContainText('後方')
  await page.keyboard.press('Escape')
  await bearing.getByRole('button', { name: '右舷' }).click()
  await expect(page.locator('.sd-hlg-component--selected')).toHaveAccessibleName(/90度/)
  await expect(page.locator('.sd-plan-equipment > :last-child')).toHaveAttribute('data-selected-part', 'true')
  await expect(page.locator('.sd-fire-warning')).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('bearing.png') })
  await page.getByRole('button', { name: '取り消し', exact: true }).click()
  await expect(page.locator('.sd-fire-warning')).toContainText('後方')
})

test('aft gun arc follows barrel rotation without moving the mount', async ({ page }, testInfo) => {
  await openDesigner(page)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  for (const name of ['手動設計', '一括操作', '全装備を外す', '兵装設計']) await button(name).click()
  await page.getByRole('searchbox').fill('10cm 30口径砲')
  await page.locator('button.sd-hlg-part', { hasText: '10cm 30口径砲' }).first().click()
  await page.getByLabel('左右対称配置').uncheck()
  await page.locator('.sd-hlg-cell--valid[aria-label="7,67"]').click()
  await page.keyboard.press('Escape')
  await page.locator('button.sd-hlg-component--weapon').click()
  const arc = page.locator('.sd-hlg-arc-label')
  await expect(arc).toHaveText('後方 320°')
  await page.screenshot({ path: testInfo.outputPath('aft.png') })
  for (const direction of ['左舷', '前方', '右舷']) {
    await button('回転').click()
    await expect(arc).toHaveText(direction + ' 320°')
  }
  await page.screenshot({ path: testInfo.outputPath('starboard.png') })
})

test('machine guns can use the full deck width with mirror placement on', async ({ page }, testInfo) => {
  await openDesigner(page)
  await page.screenshot({ path: testInfo.outputPath('deck.png') })
  const guns = page.locator('button.sd-hlg-component--weapon[aria-label^="20mm"]')
  await guns.first().click({ modifiers: ['Control'] })
  await expect(page.getByLabel('左右対称配置')).toBeChecked()
  const edge = page.locator('.sd-hlg-cell--valid.sd-hlg-cell--edge-port[aria-label^="0,"]').first()
  await expect(edge).toBeVisible()
  await edge.click()
  await expect(guns).toHaveCount(6)
  await page.keyboard.press('Escape')
  await page.screenshot({ path: testInfo.outputPath('outer-guns.png') })
})

test('concentrated armor guide compares the current VP with the strict limit', async ({ page }, testInfo) => {
  await openDesigner(page)
  const guide = page.locator('.sd-vp-guide')
  await expect(guide).toContainText('集中防御の目安 51マス')
  await expect(guide).toHaveAttribute('data-over', 'false')
  await expect(guide.locator('strong')).toHaveText('VP 51マス · 集中防御')
  await page.screenshot({ path: testInfo.outputPath('vp.png') })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  for (const name of ['手動設計', '一括操作', '全装備を外す', '兵装設計']) await button(name).click()
  await expect(guide.locator('.sd-vp-span')).toHaveCount(0)
  await page.getByRole('searchbox').fill('10cm 30口径砲')
  await page.locator('button.sd-hlg-part', { hasText: '10cm 30口径砲' }).first().click()
  const cell = page.locator('.sd-hlg-cell--valid[aria-label="7,67"]')
  await cell.hover()
  await expect(guide.locator('strong')).toHaveText('VP 3マス · 集中防御')
  await cell.click()
  await page.keyboard.press('Escape')
  await expect(guide.locator('strong')).toHaveText('VP 3マス · 集中防御')
  await page.setViewportSize({ width: 390, height: 844 })
  const label = guide.locator('.sd-vp-label')
  await expect(label).toBeInViewport({ ratio: 1 })
  const box = (await label.boundingBox())!
  const key = (await page.locator('.sd-legal-key').boundingBox())!
  expect(box.x + box.width <= key.x || box.y >= key.y + key.height).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('vp-mobile.png') })
})

test('VP markers match the palette, selection, plan and defense help', async ({ page }, testInfo) => {
  await openDesigner(page)
  const gun = page.locator('button.sd-hlg-component[aria-label^="10cm"]').first()
  const depth = page.locator('button.sd-hlg-component[aria-label^="爆雷投射機"]').first()
  const badge = page.locator('.sd-fire-status .sd-vp-badge')
  await expect(gun).toHaveAttribute('data-vital', 'true')
  await expect(depth).toHaveAttribute('data-vital', 'false')
  expect(await gun.evaluate(node => getComputedStyle(node, '::before').backgroundColor)).toBe('rgb(131, 237, 250)')
  await depth.click()
  await expect(badge).toHaveText('VP対象外')
  await page.keyboard.press('Escape')
  await gun.click()
  await expect(badge).toHaveText('VP対象')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '手動設計' }).click()
  const search = page.getByRole('searchbox')
  for (const [name, label] of [['10cm 30口径砲', 'VP対象'], ['爆雷投射機', 'VP対象外']] as const) {
    await search.fill(name)
    await expect(page.locator('.sd-hlg-part .sd-vp-badge').first()).toHaveText(label)
  }
  await search.clear()
  await page.screenshot({ path: testInfo.outputPath('vp-parts.png') })
  await page.getByRole('button', { name: '防御', exact: true }).click()
  await expect(page.getByText(/艦首・艦尾.*半減/)).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('vp-armor.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(gun).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('vp-markers-mobile.png') })
})

test('plan selects a battleship turret at the housing edge and barrel tip', async ({ page }, info) => {
  await page.setViewportSize({ width: 1600, height: 940 })
  await openBattleshipWithGallery(page)
  const guns = page.locator('button.sd-hlg-component--weapon[aria-label^="46cm"]')
  await expect(guns).toHaveCount(3)
  const map = page.locator('canvas.sd-placement-map')
  await expect(page.locator('.sd-hlg-cell[data-vacant]').first()).toBeVisible()
  await expect.poll(() => map.evaluate(el => {
    const canvas = el as HTMLCanvasElement
    const bounds = canvas.getBoundingClientRect()
    const ctx = canvas.getContext('2d')!
    const hardware = document.querySelectorAll('.sd-weapon-hits rect')
    return hardware.length > 0 && Array.from(hardware).every(item => {
      const box = item.getBoundingClientRect()
      const x = (box.left + box.width / 2 - bounds.left) * canvas.width / bounds.width
      const y = (box.top + box.height / 2 - bounds.top) * canvas.height / bounds.height
      return ctx.getImageData(x, y, 1, 1).data[3] === 0
    })
  })).toBe(true)
  await page.screenshot({ path: info.outputPath('deck-vacancies.png') })
  const outlines = page.locator('.sd-plan-equipment [data-outline="weapon"]')
  for (const index of [0, 2]) {
    const gun = guns.nth(index)
    const pivot = (await gun.boundingBox())!
    const drawing = (await outlines.nth(index).boundingBox())!
    const x = index === 0 ? drawing.x + drawing.width - 2 : drawing.x + 2
    expect(x < pivot.x || x > pivot.x + pivot.width).toBe(true)
    await page.mouse.click(x, drawing.y + drawing.height / 2)
    await expect(gun).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('Escape')
    await expect(gun).toHaveAttribute('aria-pressed', 'false')
    const housing = (await outlines.nth(index).boundingBox())!
    const button = (await gun.boundingBox())!
    await page.mouse.click(button.x + button.width / 2, housing.y + housing.height * .18)
    await expect(gun).toHaveAttribute('aria-pressed', 'true')
    await page.screenshot({ path: info.outputPath('turret-' + index + '.png') })
    await page.keyboard.press('Escape')
  }
})
