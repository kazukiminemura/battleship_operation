import { test, expect } from '@playwright/test'
import { skipOpening, openPort, returnToPort, enterDesigner, openDesigner, purchaseAndDeploy, openHullPicker, selectHull, openPartShortcuts } from './designer-helpers'

for (const [shipClass, hull, main, count] of [
  ['battleship', 'hull.national.jp.bbv.1', '46cm 45口径砲', 3],
  ['cruiser', 'hull.national.jp.ca.1', '15.5cm 60口径砲', 4],
  ['cruiser', 'hull.cruiser.light', '15.5cm 60口径砲', 4],
  ['cruiser', 'hull.cruiser.player', '20.3cm 50口径砲', 5],
  ['battleship', 'hull.battleship.basic', '46cm 45口径砲', 3],
] as const) {
  test(`factory ${hull} deploys without equipment research or purchases`, async ({ page }, info) => {
    const national = hull.startsWith('hull.national.')
    if (national) await page.addInitScript(progress =>
      localStorage.setItem('battleship-campaign-v1', JSON.stringify(progress)), { shipClass, nationalHulls: [hull] })
    await openDesigner(page, national ? undefined : shipClass)
    await selectHull(page, hull)
    await page.getByRole('button', { name: '手動設計' }).click()
    await expect(page.locator(`button.sd-hlg-component--weapon[aria-label^="${main}"]`)).toHaveCount(count)
    await expect(page.locator('.sd-design-status')).toContainText('装備費 0')
    if (national) {
      await page.getByRole('button', { name: '3Dドック' }).click()
      await expect(page.locator('.sd-center .sd-3d-preview-stage')).toBeVisible()
      await expect(page.locator('.sd-center .sd-drawing-tools')).toBeHidden()
      const center = (await page.locator('.sd-center').boundingBox())!
      const dock = (await page.locator('.sd-3d-preview-stage').boundingBox())!
      expect(dock.height).toBeGreaterThan(center.height * .7)
      await page.screenshot({ path: info.outputPath('factory-dock.png') })
    }
    await page.locator('.sd-btn-deploy').click()
    await skipOpening(page)
    await expect(page.locator('.sd-root--design')).toHaveCount(0)
    await expect(page.locator('.dock-transition')).toHaveCount(0)
    await page.keyboard.press('Space')
    await expect(page.getByRole('group', { name: '戦場ズーム' })).toBeVisible()
  })
}

test('ship research persists light cruiser before heavy cruiser and battleship across reloads', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({ credits: 4400, unlocked: 7 })))
  await openDesigner(page)
  const picker = await openHullPicker(page)
  await expect(picker.locator('[data-locked-class="cruiser"]')).toBeDisabled()
  await expect(picker.locator('[data-locked-class="battleship"]')).toBeDisabled()
  await page.keyboard.press('Escape')
  await returnToPort(page)
  await page.locator('[data-panel="tech"]').click()
  await page.getByRole('button', { name: '艦種開発' }).click()
  await expect(page.getByRole('button', { name: /戦艦を開発/ })).toBeDisabled()
  const heavy = page.getByRole('button', { name: /^重巡洋艦を開発/ })
  await expect(heavy).toBeDisabled()
  await page.getByRole('button', { name: /^軽巡洋艦を開発/ }).click()
  await expect(page.locator('.sd-campaign[open] header strong')).toHaveText('3,900')
  await expect(heavy).toBeEnabled()
  await expect(page.getByRole('button', { name: /戦艦を開発/ })).toBeDisabled()
  await openDesigner(page)
  await selectHull(page, 'hull.cruiser.light')
  await expect(page.locator('.sd-ship-picker')).toContainText('軽巡洋艦 原型')
  await openHullPicker(page)
  await expect(picker.locator('[data-hull-id="hull.cruiser.player"]')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await returnToPort(page)
  await page.locator('[data-panel="tech"]').click()
  await page.getByRole('button', { name: '艦種開発' }).click()
  await expect(page.getByLabel('船体の種類')).toHaveValue('軽巡洋艦')
  await heavy.click()
  await expect(page.locator('.sd-campaign[open] header strong')).toHaveText('3,200')
  await returnToPort(page)
  await enterDesigner(page)
  await selectHull(page, 'hull.cruiser.player')
  await expect(page.locator('.sd-ship-picker')).toContainText('重巡洋艦 原型')
  await openHullPicker(page)
  await expect(picker.locator('[data-locked-class="battleship"]')).toBeDisabled()
  await page.keyboard.press('Escape')
  await returnToPort(page)
  await page.locator('[data-panel="tech"]').click()
  await page.getByRole('button', { name: '艦種開発' }).click()
  await page.getByRole('button', { name: /戦艦を開発/ }).click()
  await expect(page.locator('.sd-campaign[open] header strong')).toHaveText('0')
  await openDesigner(page)
  await openHullPicker(page)
  for (const id of ['hull.destroyer.basic', 'hull.cruiser.light', 'hull.cruiser.player', 'hull.battleship.basic']) {
    await expect(picker.locator(`[data-hull-id="${id}"]`)).toBeEnabled()
  }
  await page.keyboard.press('Escape')
  await selectHull(page, 'hull.battleship.basic')
  await expect(page.locator('.sd-ship-picker')).toContainText('戦艦 原型')
  await expect(page.locator('.sd-btn-deploy')).toHaveText('出撃')
})

// The starter destroyer has 10 weapons (including the stern depth charge) and 4 other parts.
test('legacy hulls remain selectable and preserve drafts without new hull level purchases', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({ credits: 1000, hullLevels: { destroyer: 3 } })))
  await openDesigner(page)
  // The prototype includes the acoustic sensor and radar before the extra gun.
  await expect(page.locator('.sd-root--design')).toHaveAttribute('data-component-count', '16')
  await openPartShortcuts(page)
  await page.getByRole('button', { name: '主砲を1基追加' }).click()
  const status = page.locator('.sd-design-status')
  await expect(page.locator('.sd-root--design')).toHaveAttribute('data-component-count', '17')
  await returnToPort(page)
  await page.locator('[data-panel="tech"]').click()
  await page.getByRole('button', { name: '艦種開発' }).click()
  const standard = page.locator('[data-hull-project]')
  await expect(standard).toHaveCount(1)
  await expect(standard).toHaveAccessibleName('駆逐艦 原型 開発済')
  await expect(standard).toBeDisabled()
  await returnToPort(page)
  await enterDesigner(page)
  await expect(page.locator('.sd-ship-picker')).toContainText('駆逐艦 原型')
  await selectHull(page, 'hull.dd.improved')
  await expect(page.locator('.sd-ship-picker')).toContainText('駆逐艦 II型（旧式）')
  await expect(status).toContainText('3,850t')
  await selectHull(page, 'hull.dd.elite')
  await expect(status).toContainText('4,375t')
  await expect(page.locator('.sd-root--design')).toHaveAttribute('data-component-count', '17')
  await selectHull(page, 'hull.destroyer.basic')
  await expect(page.locator('.sd-root--design')).toHaveAttribute('data-component-count', '17')
  await selectHull(page, 'hull.dd.elite')
  await purchaseAndDeploy(page)
  await expect(page.locator('.sd-root')).toHaveCount(0)
  await openDesigner(page)
  await expect(page.locator('.sd-ship-picker')).toContainText('駆逐艦 III型（旧式）')
  await expect(page.locator('.sd-root--design')).toHaveAttribute('data-component-count', '17')
})

test('direct ship selection restores drafts and deploys the selected class', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openDesigner(page, 'battleship')
  // The prototype includes the acoustic sensor and radar before the extra gun.
  await expect(page.locator('.sd-root--design')).toHaveAttribute('data-component-count', '16')
  await openPartShortcuts(page)
  await page.getByRole('button', { name: '主砲を1基追加' }).click()
  await selectHull(page, 'hull.cruiser.player')
  await expect(page.locator('.sd-ship-picker')).toContainText('重巡洋艦 原型')
  await selectHull(page, 'hull.destroyer.basic')
  await expect(page.locator('.sd-root--design')).toHaveAttribute('data-component-count', '17')
  await selectHull(page, 'hull.battleship.basic')
  await expect(page.locator('.sd-ship-picker')).toContainText('戦艦 原型')
  await page.locator('.sd-btn-deploy').click()
  await skipOpening(page)
  await expect(page.locator('.sd-root')).toHaveCount(0)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('battleship-freeform-designer-v1')!).design.shipClass)).toBe('battleship')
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

test('national research is filtered, gated and saved with the deployed design', async ({ page }, testInfo) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({ credits: 5000 })))
  await openPort(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('[data-panel="tech"]').click()
  await page.getByRole('button', { name: '艦種開発', exact: true }).click()
  await expect(page.getByRole('button', { name: '各国船体', exact: true })).toHaveCount(0)
  const branches = page.locator('button[data-ship-branch]')
  const branch = (type: string) => page.locator(`button[data-ship-branch="${type}"]`)
  await expect(branches).toHaveCount(4)
  const boxes = await branches.evaluateAll(buttons => buttons.map(button => {
    const { left, top, bottom } = button.getBoundingClientRect()
    return { type: button.dataset.shipBranch, left, top, bottom }
  }))
  expect(boxes.map(box => box.type)).toEqual(['destroyer', 'lightCruiser', 'cruiser', 'battleship'])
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
  for (const [type, name, code] of [
    ['lightCruiser', '軽巡洋艦', 'ca.1'], ['cruiser', '重巡洋艦', 'ca.10'], ['battleship', '戦艦', 'bb.1'],
  ] as const) {
    await branch(type).click()
    await expect(branch(type)).toHaveAttribute('aria-pressed', 'true')
    await expect(standard).not.toBeVisible()
    await expect(page.getByRole('button', { name: new RegExp('^' + name + 'を開発') })).toBeVisible()
    await expect(family).toHaveValue(name)
    await expect(page.locator(`[data-national-project="hull.national.jp.${code}"]`)).toBeDisabled()
    await expect(project(1)).not.toBeVisible()
  }
  await family.selectOption('軽巡洋艦')
  await expect(page.locator('.sd-cruiser-battery')).toContainText('3連装 × 4基')
  await expect(page.locator('[data-national-project="hull.national.jp.ca.10"]')).toHaveCount(0)
  await page.screenshot({ path: testInfo.outputPath('light-tree.png') })
  await family.selectOption('重巡洋艦')
  await expect(page.locator('.sd-cruiser-battery')).toContainText('2連装 × 5基')
  await page.screenshot({ path: testInfo.outputPath('heavy-tree.png') })
  await expect(page.locator('[data-national-project="hull.national.jp.ca.1"]')).toHaveCount(0)
  await family.selectOption('')
  await page.getByLabel('船体名で検索').fill('軽巡洋艦')
  await expect(page.locator('[data-hull-project]')).toHaveCount(1)
  await expect(page.locator('[data-hull-project="hull.cruiser.light"]')).toBeVisible()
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
  await selectHull(page, 'hull.national.jp.dd.2')
  await expect(page.locator('.sd-ship-picker')).toContainText('駆逐艦Ⅱ(日)')
  await page.locator('.sd-btn-deploy').click()
  await skipOpening(page)
  await expect(page.locator('.sd-root')).toHaveCount(0)
  await openDesigner(page)
  await expect(page.getByLabel('艦船選択')).toHaveAttribute('value', 'hull.national.jp.dd.2')
})

test('preview standard and undeveloped national ships without paying for research', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.setViewportSize({ width: 1440, height: 960 })
  await openPort(page)
  await page.locator('[data-panel="tech"]').click()
  await page.getByRole('button', { name: '艦種開発', exact: true }).click()
  const credits = page.locator('.sd-campaign-summary strong')
  const initial = await credits.innerText()
  await page.getByLabel('船体の種類').selectOption('')
  const cards = page.locator('.sd-hull-paths [data-owned]')
  await expect(cards).toHaveCount(268)
  const ids = await cards.evaluateAll(nodes => nodes.map(card => {
    const project = card.querySelector<HTMLElement>('[data-hull-project], [data-national-project]')!.dataset
    return [project.hullProject ?? project.nationalProject, card.querySelector<HTMLElement>('[data-preview]')?.dataset.preview]
  }))
  expect(ids.map(pair => pair[1])).toEqual(ids.map(pair => pair[0]))
  await page.locator('[data-ship-branch="battleship"]').click()
  const prototype = page.locator('.sd-hull-level [data-preview]')
  const national = page.locator('.sd-national-row [data-preview]').first()
  for (const button of [prototype, national]) {
    await button.scrollIntoViewIfNeeded()
    await expect.poll(() => button.locator('canvas').evaluate(node => {
      const canvas = node as HTMLCanvasElement
      return canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data.some(v => v > 0)
    })).toBe(true)
    await button.click()
    const viewer = page.getByRole('dialog', { name: /^船体3D/ })
    await expect(viewer.locator('strong')).toHaveText((await button.getAttribute('aria-label'))!.replace('3Dで見る　', ''))
    const view = () => viewer.locator('canvas').evaluate(node => {
      const canvas = node as HTMLCanvasElement
      const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
      return data.reduce((sum, n, i) => i % 4 === 3 ? sum + n : sum, 0)
    })
    const original = await view()
    await viewer.getByText('右回転').click()
    expect(await view()).not.toBe(original)
    await viewer.getByText('視点を戻す').click()
    expect(await view()).toBe(original)
    await page.keyboard.press('Escape')
    await expect(button).toBeFocused()
  }
  await page.screenshot({ path: info.outputPath('hulls.png') })
  await expect(credits).toHaveText(initial)
  expect(errors).toEqual([])
})

test('compare the standard and giant bow drills across national hulls', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await openPort(page)
  await page.locator('[data-panel="tech"]').click()
  await page.getByRole('button', { name: '艦種開発', exact: true }).click()
  await page.locator('[data-ship-branch="battleship"]').click()
  await page.getByLabel('船体名で検索').fill('ドリル')
  const previews = page.locator('.sd-national-row [data-preview]')
  await expect(previews).toHaveCount(8)
  for (const id of ['drill', 'megadrill']) {
    await page.locator('[data-preview="hull.national.jp.bb.' + id + '"]').click()
    const viewer = page.getByRole('dialog', { name: /^船体3D/ })
    await expect(viewer).toContainText(id === 'drill' ? 'ドリル戦艦(日)' : '超巨大ドリル戦艦(日)')
    const frame = () => viewer.locator('canvas').evaluate(el => {
      const canvas = el as HTMLCanvasElement
      const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
      return pixels.reduce((total, value, i) => i % 4 === 3 ? total + value : total, 0)
    })
    const first = await frame()
    expect(first).toBeGreaterThan(0)
    await expect.poll(frame).not.toBe(first)
    await viewer.screenshot({ path: info.outputPath(id + '.png') })
    await page.keyboard.press('Escape')
  }
})

test('fit the giant drill inside both design views', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 960 })
  const id = 'hull.national.jp.bb.megadrill'
  await page.addInitScript(id => localStorage.setItem('battleship-campaign-v1',
    JSON.stringify({ shipClass: 'battleship', nationalHulls: [...[1, 2, 3, 4].map(n => 'hull.national.jp.bb.' + n), id] })), id)
  await openDesigner(page)
  await selectHull(page, id)
  for (const [area, path] of [
    ['.sd-blueprint svg', '.sd-blueprint svg > path'],
    ['.sd-hlg-grid-wrap', '.sd-hull-plan-outline > path:nth-of-type(2)'],
  ] as const) {
    const frame = (await page.locator(area).boundingBox())!
    const outline = (await page.locator(path).first().boundingBox())!
    expect(outline.x + outline.width).toBeLessThanOrEqual(frame.x + frame.width)
    const bounds = await page.locator(path).first().evaluate(el => (el as SVGPathElement).getBBox().width)
    // 960 drawing units for the hull plus a 30% bow extension.
    expect(bounds).toBeCloseTo(1248, -1)
  }
  await page.screenshot({ path: info.outputPath('drawings.png') })
})

test('side and plan share the same hull scale and horizontal origin', async ({ page }, info) => {
  const drill = 'hull.national.jp.bb.megadrill'
  await page.addInitScript(id => localStorage.setItem('battleship-campaign-v1',
    JSON.stringify({ shipClass: 'battleship', nationalHulls: [...[1, 2, 3, 4].map(n => 'hull.national.jp.bb.' + n), id] })), drill)
  await page.setViewportSize({ width: 1500, height: 810 })
  await openDesigner(page)
  for (const id of ['hull.destroyer.basic', 'hull.battleship.basic', drill]) {
    await selectHull(page, id)
    const positions = await page.evaluate(() => {
      const measure = (selector: string) => {
        const matrix = document.querySelector<SVGSVGElement>(selector)!.getScreenCTM()!
        return [20, 500, 980].map(x => new DOMPoint(x, 0).matrixTransform(matrix).x)
      }
      return { side: measure('.sd-blueprint > svg'), plan: measure('.sd-plan-equipment') }
    })
    await page.screenshot({ path: info.outputPath(id + '.png') })
    positions.side.forEach((x, i) => expect.soft(Math.abs(x - positions.plan[i]!), id).toBeLessThan(1))
  }
})
