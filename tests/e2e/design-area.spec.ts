import { expectPlacementColor, openPartShortcuts } from './designer-helpers'
import { expect, test } from '@playwright/test'

test('the hull grid stays visible when switching from free space to exact mount locations', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.locator('[data-panel=design]').click()
  const grid = page.locator('.sd-plan-grid')
  const free = page.locator('.sd-hlg-cell[data-vacant]')
  await expect(grid).toBeVisible()
  await expect(grid).toHaveAttribute('fill', /^url\(#/)
  await expectPlacementColor(free, 'vacant')
  const deck = await free.count()
  expect(deck).toBeLessThan(await page.locator('.sd-hlg-cell--inside').count())
  await page.getByRole('button', { name: '機関設計' }).click()
  await expect(free.first()).toBeVisible()
  expect(await free.count()).toBeLessThan(deck)
  await page.getByRole('button', { name: '兵装設計' }).click()
  await page.getByRole('button', { name: '手動設計' }).click()
  await page.getByRole('searchbox').fill('10cm 30口径砲')
  await page.locator('button.sd-hlg-part').first().click()
  await expect(grid).toBeVisible()
  await expect(free).toHaveCount(0)
  await expect(page.locator('.sd-hlg-cell--valid').first()).toBeVisible()
  const equipment = page.locator('.sd-plan-equipment')
  await expect(equipment.locator('path').first()).toBeVisible()
  await expect(equipment).toHaveCSS('pointer-events', 'none')
  expect(await equipment.evaluate(layer => {
    const z = (element: Element) => Number(getComputedStyle(element).zIndex)
    return ['.sd-placement-map', '.sd-barrel-overlay', '.sd-hull-plan-outline:not(.sd-plan-equipment)']
      .every(selector => z(layer) > z(layer.parentElement!.querySelector(selector)!))
  })).toBe(true)
  expect(await page.locator('.sd-placement-stations').evaluate(stations =>
    !!(stations.compareDocumentPosition((stations as SVGPathElement).ownerSVGElement!.querySelector('.sd-blueprint-part')!) & Node.DOCUMENT_POSITION_FOLLOWING)
  )).toBe(true)
  await page.getByRole('button', { name: '配置を終了' }).click()
  await expect(free).toHaveCount(deck)
  await expectPlacementColor(free, 'vacant')
})

test('engine and weapon design switch the drawing, parts and mounted equipment together', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.locator('[data-panel=design]').click()
  const engines = page.getByRole('button', { name: '機関設計' })
  const weapons = page.getByRole('button', { name: '兵装設計' })
  await expect(weapons).toHaveAttribute('aria-pressed', 'true')
  await engines.click()
  await expect(page.locator('.sd-mounted')).toHaveCount(0)
  const installed = page.locator('.sd-installed-engines button')
  await expect(installed).toHaveCount(4)
  await expect(page.locator('.sd-blueprint-part[aria-label^="10cm"]')).toHaveCount(0)
  await openPartShortcuts(page)
  await page.getByRole('button', { name: 'ボイラーIを1基追加', exact: true }).click()
  await expect(installed).toHaveCount(5)
  await page.getByRole('button', { name: '取り消し' }).click()
  await expect(installed).toHaveCount(4)
  await page.getByRole('button', { name: '手動設計' }).click()
  const filter = page.getByLabel('部品の分類')
  await expect(filter.locator('option[value=weapon]')).toHaveCount(0)
  await filter.selectOption('funnel')
  await expect(page.locator('.sd-hlg-component--funnel')).toHaveCount(1)
  await page.locator('.sd-hlg-part').first().click()
  await expect(page.locator('.sd-placing')).toBeVisible()
  await weapons.click()
  await expect(page.locator('.sd-placing')).toHaveCount(0)
  await expect(filter).toHaveValue('all')
  await expect(filter.locator('option[value=boiler]')).toHaveCount(0)
  await expect(page.locator('.sd-mounted-aux button')).toHaveCount(8)
  await page.setViewportSize({ width: 3840, height: 2160 })
  await engines.click()
  await expect(engines).toBeInViewport({ ratio: 1 })
  await expect(installed.first()).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: info.outputPath('engine-area.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(weapons).toBeInViewport({ ratio: 1 })
  await expect(engines).toBeInViewport({ ratio: 1 })
})

test('starter and added turbine I share the same footprint and elevation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.locator('[data-panel=design]').click()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('機関設計').click()
  const turbines = page.locator('button.sd-hlg-component--turbine')
  await expect(turbines).toHaveCount(1)
  for (const mode of ['quick', 'manual']) {
    if (mode === 'quick') {
      await openPartShortcuts(page)
      await button('タービンIを1基追加').click()
    } else {
      await button('手動設計').click()
      await page.getByRole('searchbox').fill('タービンI')
      await page.locator('button.sd-hlg-part').first().click()
      // A turbine pair now fits across the beam. Compare one new unit with the starter.
      await page.getByLabel('左右対称配置').uncheck()
      await button('候補に置く').click()
      await button('配置を終了').click()
    }
    for (const view of [turbines, page.locator('.sd-blueprint-part[aria-label^="タービンI"] .sd-blueprint-hitbox')]) {
      await expect(view).toHaveCount(2)
      // Read both sizes in the same frame while the toolbar settles.
      const [initial, added] = await view.evaluateAll(nodes => nodes.map(node => {
        const { width, height } = node.getBoundingClientRect()
        return { width, height }
      }))
      if (!initial || !added) throw new Error('Missing turbine drawing')
      expect(initial.width).toBeGreaterThan(0)
      expect(added.width).toBeCloseTo(initial.width, 1)
      expect(added.height).toBeCloseTo(initial.height, 1)
    }
    await turbines.last().click()
    await expect(turbines.last()).toHaveAttribute('aria-pressed', 'true')
    await expect(button('回転')).toHaveCount(0)
    await button('取り消し').click()
    await expect(turbines).toHaveCount(1)
  }
})

test('weapons and engines use identical grid coordinates while their legal positions differ', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.locator('[data-panel=design]').click()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('手動設計').click()
  await page.getByRole('button', { name: '一括操作' }).click()
  await button('全装備を外す').click()
  for (const size of [{ width: 1280, height: 720 }, { width: 3840, height: 2160 }]) {
    await page.setViewportSize(size)
    const measure = async (area: string, name: string) => {
      await button(area).click()
      await page.getByRole('searchbox').fill(name)
      await page.locator('button.sd-hlg-part', { hasText: name }).first().click()
      await expect(page.locator('.sd-hlg-cell--valid').first()).toBeVisible()
      return page.locator('.sd-hlg-grid').evaluate(grid => {
        const rect = (element: Element) => {
          const { x, y, width, height } = element.getBoundingClientRect()
          return { x, y, width, height }
        }
        return {
          frame: rect(grid),
          tiles: [...grid.querySelectorAll('.sd-hlg-cell')].map(rect),
          centres: [...grid.querySelectorAll('.sd-hlg-cell--valid')].map(tile => tile.getAttribute('aria-label')),
        }
      })
    }
    const gun = await measure('兵装設計', '10cm 30口径砲')
    for (const name of ['ボイラーI', 'タービンI']) {
      const engine = await measure('機関設計', name)
      expect(engine.frame).toEqual(gun.frame)
      expect(engine.tiles).toEqual(gun.tiles)
      expect(engine.centres).not.toEqual(gun.centres)
    }
  }
})

test('either side rotates the pair, skips interference and changes height in one edit', async ({ page }) => {
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.locator('[data-panel=design]').click()
  const mounts = page.locator('button.sd-hlg-component[aria-label^="20mm"]')
  const rotate = page.getByRole('button', { name: '回転', exact: true })
  const height = page.getByLabel('選択砲台の高さ')
  const undo = page.getByRole('button', { name: /取り消し/ })
  const checkPair = async (metres: number, port: number, starboard: number) => {
    await expect(mounts.nth(0)).toHaveAccessibleName(new RegExp(`砲台高${metres}m、${port}度`))
    await expect(mounts.nth(1)).toHaveAccessibleName(new RegExp(`砲台高${metres}m、${starboard}度`))
  }
  await mounts.first().click()
  await rotate.click()
  await checkPair(0, 270, 90)
  await height.selectOption('4')
  await checkPair(4, 270, 90)
  await expect(mounts.nth(2)).toHaveAccessibleName(/砲台高0m、180度/)
  await undo.click()
  await checkPair(0, 270, 90)
  await undo.click()
  await checkPair(0, 0, 0)
  await mounts.nth(1).click()
  await rotate.click()
  await checkPair(0, 270, 90)
  await rotate.click()
  await checkPair(0, 180, 180)
  await rotate.click()
  await checkPair(0, 0, 0)
  await page.getByLabel('左右対称配置').uncheck()
  await rotate.click()
  await height.selectOption('2')
  await expect(mounts.first()).toHaveAccessibleName(/砲台高0m、0度/)
  await expect(mounts.nth(1)).toHaveAccessibleName(/砲台高2m、90度/)
})

test('deleting a selected pair removes only those two and undo restores both', async ({ page }) => {
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.locator('[data-panel=design]').click()
  const guns = page.locator('button.sd-hlg-component[aria-label^="20mm"]')
  const positions = () => guns.evaluateAll(items => items.map(item => item.getAttribute('style')))
  await expect(guns).toHaveCount(4)
  const before = await positions()
  await guns.nth(1).click()
  await page.getByRole('button', { name: '2基を削除', exact: true }).click()
  await expect(guns).toHaveCount(2)
  expect(await positions()).toEqual(before.slice(2))
  const undo = page.getByRole('button', { name: /取り消し/ })
  await undo.click()
  expect(await positions()).toEqual(before)
  const grid = await page.locator('.sd-hlg-grid').boundingBox()
  if (!grid) throw new Error('Missing grid')
  await guns.first().hover()
  await page.mouse.down()
  await page.mouse.move(grid.x + grid.width / 2, grid.y - 15, { steps: 4 })
  await page.mouse.up()
  await expect(guns).toHaveCount(2)
  await undo.click()
  expect(await positions()).toEqual(before)
})

test('select either mirrored mount, preview one on the centreline and undo the merge', async ({ page }) => {
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.locator('[data-panel=design]').click()
  const guns = page.locator('button.sd-hlg-component[aria-label^="20mm"]')
  const selected = page.locator('button.sd-hlg-component[aria-pressed=true]')
  await guns.nth(1).click()
  await expect(selected).toHaveCount(2)
  await expect(page.locator('.sd-blueprint-part[data-selected=true]')).toHaveCount(2)
  const toggle = page.getByLabel('左右対称配置')
  await toggle.uncheck()
  await expect(selected).toHaveCount(1)
  await toggle.check()
  await expect(selected).toHaveCount(2)
  // The new forward turret covers row 28. Use the open deck behind the funnel.
  const centre = page.locator('.sd-hlg-cell--movable[aria-label="7,58"]')
  await expect(centre).toBeVisible()
  await centre.hover()
  await expect(page.locator('.sd-move-ghost')).toHaveCount(1)
  await centre.click()
  await expect(guns).toHaveCount(3)
  await expect(selected).toHaveCount(0)
  await expect(page.locator('.sd-hlg-cell--movable')).toHaveCount(0)
  await guns.first().click()
  await expect(selected).toHaveCount(1)
  await page.locator('.sd-hlg-cell--movable[aria-label="6,58"]').hover()
  await expect(page.locator('.sd-ghost-outline[data-valid=true]')).toHaveCount(2)
  await expect(page.locator('.sd-move-ghost')).toHaveCount(2)
  await expect(page.locator('.sd-plan-part-label:visible')).toHaveCount(0)
  await page.getByRole('button', { name: /取り消し/ }).click()
  await expect(guns).toHaveCount(4)
  await guns.first().click()
  await expect(selected).toHaveCount(2)
})

test('copy stays active over existing mounts and places the two visible outlines together', async ({ page }) => {
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.locator('[data-panel=design]').click()
  const guns = page.locator('button.sd-hlg-component[aria-label^="20mm"]')
  await guns.first().click()
  await page.locator('.sd-copy-button').click()
  await guns.last().click()
  await expect(page.locator('.sd-placing')).toContainText('連続コピー')
  const target = page.locator('.sd-hlg-cell--valid[aria-label^="6,"]').first()
  await target.hover()
  await expect(page.locator('.sd-ghost-outline[data-valid=true]')).toHaveCount(2)
  const boxes = await page.locator('.sd-hlg-placement-ghost').evaluateAll(items => items.map(x => x.getBoundingClientRect().toJSON()))
  await target.click()
  await expect(guns).toHaveCount(6)
  expect(await guns.evaluateAll(items => items.slice(-2).map(x => x.getBoundingClientRect().toJSON()))).toEqual(boxes)
  await page.getByRole('button', { name: /取り消し/ }).click()
  await expect(guns).toHaveCount(4)
})

test('side view follows plan placement and commits only green positions', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.locator('[data-panel=design]').click()
  const side = page.locator('.sd-blueprint > svg')
  const ghost = side.locator('.sd-side-ghost')
  const parts = page.locator('button.sd-hlg-component')
  for (const name of ['主砲', 'ボイラーI', '小型煙突I']) {
    if (name === 'ボイラーI') await page.getByRole('button', { name: '機関設計', exact: true }).click()
    await openPartShortcuts(page)
    await page.getByRole('button', { name: name + 'を配置', exact: true }).click()
    const count = await parts.count()
    await page.locator('.sd-hlg-cell--valid').first().hover()
    await expect(ghost).toHaveCSS('color', 'rgb(57, 255, 128)')
    const position = await ghost.getAttribute('transform')
    const point = await ghost.evaluate(node => {
      const matrix = (node as SVGGraphicsElement).getScreenCTM()!
      return { x: matrix.e, y: matrix.f + 70 * matrix.a }
    })
    const stern = await side.evaluate(svg => {
      const matrix = (svg as SVGSVGElement).getScreenCTM()!
      return matrix.e + 35 * matrix.a
    })
    await page.mouse.move(stern, point.y)
    await expect(ghost).toHaveCSS('color', 'rgb(255, 82, 82)')
    await page.mouse.click(stern, point.y)
    await expect(parts).toHaveCount(count)
    await page.mouse.move(point.x, point.y)
    await expect(ghost).toHaveAttribute('transform', position!)
    await expect(ghost).toHaveAttribute('data-valid', 'true')
    await page.mouse.click(point.x, point.y)
    await expect(parts).toHaveCount(count + 1)
    await page.keyboard.press('Escape')
    await expect(ghost).toHaveCount(0)
  }
})

test('weapon outlines and barrel clearances share placement colours above the deck', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.locator('[data-panel=design]').click()
  await openPartShortcuts(page)
  for (const name of ['主砲を配置', '魚雷を配置']) {
    await page.getByRole('button', { name, exact: true }).click()
    for (const [target, color] of [
      ['.sd-hlg-cell--valid', 'rgb(57, 255, 128)'],
      ['.sd-hlg-cell--inside:not(.sd-hlg-cell--valid,.sd-hlg-cell--snap)', 'rgb(255, 82, 82)'],
    ] as const) {
      await page.locator(target).first().hover()
      const outline = page.locator('.sd-ghost-outline').first()
      await expect(outline.locator('path')).toHaveCSS('stroke', color)
      await expect(outline).toHaveCSS('border-style', 'none')
      await expect(page.locator('.sd-barrel-overlay g[data-valid] rect').last()).toHaveCSS('stroke', color)
      await expect(page.locator('.sd-hlg-placement-ghost').first()).toHaveCSS('border-top-color', color)
    }
    await page.keyboard.press('Escape')
  }
})

test('gun, torpedo, turbine and boiler show bright centres over the appropriate background at 4K', async ({ page }) => {
  await page.setViewportSize({ width: 3840, height: 2160 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.locator('[data-panel=design]').click()
  for (const name of ['10cm', '53.3cm', 'タービン', 'ボイラー']) {
    if (name === 'タービン') await page.getByRole('button', { name: '機関設計' }).click()
    await page.locator(`button.sd-hlg-component[aria-label^="${name}"]`).first().click()
    const marked = page.locator('.sd-hlg-cell--movable')
    await expectPlacementColor(marked, 'valid')
    await expect(page.locator('.sd-hlg-grid')).toHaveCSS('gap', '0px')
    const fringe = page.locator('.sd-hlg-cell--snap')
    await expectPlacementColor(fringe, name === 'タービン' || name === 'ボイラー' ? 'vacant' : 'clear')
  }
})

for (const [name, category, from, to] of [
  ['小型煙突I', 'funnel', '兵装設計', '機関設計'],
  ['小型艦橋', 'bridge', '機関設計', '兵装設計'],
] as const) {
  test(`${name} can be placed and edited across both design areas`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await page.keyboard.press('Enter')
    await page.locator('[data-panel=design]').click()
    const button = (label: string) => page.getByRole('button', { name: label, exact: true })
    const parts = page.locator('button.sd-hlg-component--' + category)
    await openPartShortcuts(page)
    if (category === 'bridge') {
      await parts.click()
      await button('削除').click()
    }
    await button(from).click()
    if (category === 'bridge') await expect(button(name + 'を配置')).toContainText('幅5 × 長さ7マス')
    const initialCount = category === 'bridge' ? 0 : 1
    await button(name + 'を配置').click()
    await expect(parts).toHaveCount(initialCount)
    await page.locator('button.sd-hlg-component--funnel').first().hover()
    await expect(page.locator('.sd-part-cursor > svg')).toHaveCSS('color', 'rgb(255, 82, 82)')
    await page.locator('.sd-hlg-cell--valid').first().hover()
    const outline = page.locator('.sd-ghost-outline')
    await expect(outline.locator('path')).toHaveCSS('stroke', 'rgb(57, 255, 128)')
    expect(await outline.evaluate(svg => [...svg.parentElement!.children].every(other =>
      other === svg || !(Number(getComputedStyle(other).zIndex) >= Number(getComputedStyle(svg).zIndex))))).toBe(true)
    await page.locator('.sd-hlg-cell--valid').first().click()
    await expect(parts).toHaveCount(initialCount + 1)
    await parts.last().click()
    const selected = page.locator('.sd-hlg-component--selected')
    const original = await selected.getAttribute('style')
    await button(to).click()
    await expect(selected).toHaveAttribute('style', original!)
    await page.locator('.sd-hlg-cell--movable').last().hover()
    await expect(outline.locator('path')).toHaveCSS('stroke', 'rgb(57, 255, 128)')
    await page.locator('.sd-hlg-cell--movable').last().click()
    await expect(selected).not.toHaveAttribute('style', original!)
    await button('取り消し').click()
    await button(name + 'を配置').click()
    await expect(parts.last()).toHaveAttribute('style', original!)
    await button('取り消し').click()
    await button('手動設計').click()
    for (const area of [from, to]) {
      await button(area).click()
      await page.getByLabel('部品の分類').selectOption(category)
      await page.locator('button.sd-hlg-part', { hasText: name }).first().click()
      await button('候補に置く').click()
      await expect(parts).toHaveCount(initialCount + 1)
      await button('取り消し').click()
    }
  })
}

test('engine room stays green and rejects drags beyond the compartment without removing the part', async ({ page }) => {
  await page.addInitScript(() => {
    const set = AudioParam.prototype.setValueAtTime
    AudioParam.prototype.setValueAtTime = function (value, time) {
      const data = document.documentElement.dataset
      if (value === 1430) data.removals = String(Number(data.removals ?? 0) + 1)
      if (value === 1260) data.snaps = String(Number(data.snaps ?? 0) + 1)
      return set.call(this, value, time)
    }
  })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.locator('[data-panel=design]').click()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('機関設計').click()
  const free = page.locator('.sd-hlg-cell[data-vacant]')
  await expect(free.first()).toBeVisible()
  const before = await free.count()
  await openPartShortcuts(page)
  await button('ボイラーIを配置').click()
  await expect(free).toHaveCount(before)
  await expect(page.locator('.sd-free-stations')).toBeVisible()
  await expect(page.locator('.sd-placement-stations')).toBeVisible()
  await button('配置を終了').click()
  const part = page.locator('button.sd-hlg-component--boiler')
  await part.click()
  const original = await part.getAttribute('style')
  const stern = page.locator('.sd-hlg-cell[aria-label="7,95"]')
  await part.hover()
  await page.mouse.down()
  await stern.hover()
  await expect(part).toHaveAttribute('style', original!)
  await expect(free.first()).toBeVisible()
  await page.mouse.move(5, 5)
  await page.mouse.up()
  await expect(part).toHaveAttribute('style', original!)
  const sounds = () => page.evaluate(() => {
    const { removals, snaps } = document.documentElement.dataset
    return [Number(removals ?? 0), Number(snaps ?? 0)]
  })
  expect(await sounds()).toEqual([0, 0])
  await page.locator('.sd-hlg-cell--movable').first().click()
  await expect(part).not.toHaveAttribute('style', original!)
  expect(await sounds()).toEqual([0, 1])
  await button('削除').click()
  await expect(part).toHaveCount(0)
  expect(await sounds()).toEqual([1, 1])
  for (const name of ['小型艦橋', '小型煙突I']) {
    await page.locator('.sd-installed-engines button', { hasText: name }).click()
    await button('削除').click()
  }
  expect(await sounds()).toEqual([3, 1])
})
