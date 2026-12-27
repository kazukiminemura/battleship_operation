import { test, expect } from '@playwright/test'
import { openDesigner, openFundedDesigner, purchaseAndDeploy, openBattleshipWithGallery } from './designer-helpers'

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
  await expect(page.locator('.sd-hlg-cell--movable, .sd-hlg-component--selected, .sd-selection-actions')).toHaveCount(0)
  await expect(page.locator('.sd-loadout-slot-cell--selected')).toHaveCount(0)
  await page.getByRole('button', { name: '取り消し' }).click()
  await expect(gun).toHaveAttribute('style', original!)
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
  const portCell = page.locator('.sd-hlg-cell--movable[aria-label^="5,"]').last()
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
