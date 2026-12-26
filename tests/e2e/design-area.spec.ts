import { expect, test } from '@playwright/test'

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
  await expect(installed).toHaveCount(3)
  await expect(page.locator('.sd-blueprint-part[aria-label^="10cm"]')).toHaveCount(0)
  await page.getByRole('button', { name: 'ボイラーIを1基追加', exact: true }).click()
  await expect(installed).toHaveCount(4)
  await page.getByRole('button', { name: '取り消し' }).click()
  await expect(installed).toHaveCount(3)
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

test('gun, torpedo, turbine and boiler paint only complete square targets at 4K', async ({ page }) => {
  await page.setViewportSize({ width: 3840, height: 2160 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.locator('[data-panel=design]').click()
  let size = 0
  for (const name of ['10cm', '53.3cm', 'タービン', 'ボイラー']) {
    if (name === 'タービン') await page.getByRole('button', { name: '機関設計' }).click()
    await page.locator(`button.sd-hlg-component[aria-label^="${name}"]`).first().click()
    const marked = page.locator('.sd-hlg-cell--movable')
    await expect(marked.first()).toBeVisible()
    const sizes = await marked.evaluateAll(tiles => tiles.map(tile => {
      const style = getComputedStyle(tile, '::before')
      return [Number.parseFloat(style.width), Number.parseFloat(style.height)]
    }))
    size ||= sizes[0]?.[0] ?? 0
    expect(size).toBeGreaterThan(0)
    expect(sizes.every(pair => pair.every(value => Math.abs(value - size) < 0.05))).toBe(true)
    const fringe = page.locator('.sd-hlg-cell--snap')
    await expect(fringe.first()).toBeAttached()
    expect(await fringe.evaluateAll(tiles => tiles.every(tile =>
      getComputedStyle(tile).backgroundColor === 'rgba(0, 0, 0, 0)' &&
      getComputedStyle(tile, '::before').content === 'none'))).toBe(true)
  }
})
