import { skipOpening, selectHull, openPartShortcuts } from './designer-helpers'
import { test, expect, type Page } from '@playwright/test'
import { starterGunPart } from '../../src/game/data/weapon-catalog'

const designLabel = '艦船設計'
const key = 'battleship-freeform-designer-v1:slot-2'
const saved = (page: Page) => page.evaluate(k => localStorage.getItem(k), key)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await expect(page.locator('.home-port')).toBeVisible()
})

test('briefing returns to port by button or Esc and allows another sortie', async ({ page }, info) => {
  const deploy = async (firstSortie = false) => {
    await button(page, '出撃').click()
    if (firstSortie) await skipOpening(page)
    await expect(page.locator('.sd-root')).toHaveCount(0)
    await expect(page.locator('.dock-transition')).toHaveCount(0)
  }
  const port = page.locator('.home-port')
  await page.setViewportSize({ width: 1280, height: 720 })
  await deploy(true)
  await page.screenshot({ path: info.outputPath('briefing.png') })
  await page.mouse.click(170, 595)
  await expect(port).toBeVisible()
  await deploy()
  await page.keyboard.press('m')
  await page.keyboard.press('Escape')
  await expect(port).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(port).toBeVisible()
  await page.setViewportSize({ width: 375, height: 812 })
  await deploy()
  await page.screenshot({ path: info.outputPath('compact.png') })
  await page.mouse.click(44, 764)
  await expect(port).toBeVisible()
  await deploy()
  await page.keyboard.press('Space')
  await expect(page.getByRole('group', { name: '艦橋指令' })).toBeVisible({ timeout: 15000 })
})

async function editSecondSlot(page: Page) {
  // Keep the purchase prompt separate from blueprint confirmation.
  await page.evaluate(part => localStorage.setItem('battleship-campaign-v1',
    JSON.stringify({ armaments: { [part]: 1 } })), starterGunPart)
  await page.reload()
  await page.keyboard.press('Enter')
  const click = (name: string) => button(page, name).click()
  await click('設計図管理')
  await click('保存枠 2')
  await click('保存')
  const original = await saved(page)
  expect(original).toBeTruthy()
  await click(designLabel)
  await openPartShortcuts(page)
  await click('主砲を1基追加')
  const edited = await page.locator('.sd-design-status').innerText()
  await click('母港へ')
  return { original, edited }
}

test('manual overwrite and sortie share the selected slot and preserve cancellation', async ({ page }, info) => {
  const click = (name: string) => button(page, name).click()
  const { original, edited } = await editSecondSlot(page)
  await click('作戦海図')
  await expect(page.getByRole('img', { name: /進入経路/ })).toBeVisible()
  await click('母港へ')
  await click(designLabel)
  expect(await page.locator('.sd-design-status').innerText()).toBe(edited)
  await click('設計図管理')
  await click('保存')
  await expect(button(page, 'キャンセル')).toBeFocused()
  await click('キャンセル')
  await click('閉じる')
  expect(await saved(page)).toBe(original)
  await click('母港へ')
  await click('出撃')
  await expect(page.locator('.sd-saves-target')).toContainText('保存枠 2')
  await page.screenshot({ path: info.outputPath('overwrite.png') })
  await page.keyboard.press('Escape')
  await expect(page.locator('.home-port')).toBeVisible()
  expect(await saved(page)).toBe(original)
  await click('出撃')
  await click('保存せず出撃')
  await skipOpening(page)
  await expect(page.locator('.sd-root')).toHaveCount(0)
  expect(await saved(page)).toBe(original)
  await page.keyboard.press('Escape')
  await expect(page.locator('.home-port')).toBeVisible()
  await click(designLabel)
  expect(await page.locator('.sd-design-status').innerText()).toBe(edited)
  await click('出撃')
  await click('保存せず出撃')
  await expect(page.locator('.sd-root')).toHaveCount(0)
  await page.keyboard.press('m')
  await page.keyboard.press('b')
  await click('出撃')
  await expect(page.locator('.sd-saves-target')).toContainText('保存枠 2')
  await click('上書きして出撃')
  await expect(page.locator('.sd-root')).toHaveCount(0)
  expect(await saved(page)).not.toBe(original)
  expect(await page.evaluate(() => localStorage.getItem('battleship-freeform-designer-v1'))).toBeNull()
})

test('a blueprint can be overwritten and loaded in port on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  const click = (name: string) => button(page, name).click()
  const { original, edited } = await editSecondSlot(page)
  await click('設計図管理')
  await click('保存')
  await click('上書き保存')
  expect(await saved(page)).not.toBe(original)
  await page.reload()
  await page.keyboard.press('Enter')
  await click('設計図管理')
  await click('保存枠 2')
  await click('読込')
  await click(designLabel)
  expect(await page.locator('.sd-design-status').innerText()).toBe(edited)
  await click('母港へ')
  await click('出撃')
  await skipOpening(page)
  await expect(page.locator('.sd-root')).toHaveCount(0)
})

test('port shows the current hull and armament, including unsaved edits and restored blueprints', async ({ page }, info) => {
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({ shipClass: 'battleship' })))
  await page.reload()
  await page.keyboard.press('Enter')
  const click = (name: string) => button(page, name).click()
  const image = page.locator('.port-flagship canvas')
  const pixels = () => image.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  const original = await pixels()
  await click('設計図管理')
  await click('保存')
  await click(designLabel)
  await openPartShortcuts(page)
  await click('主砲を1基追加')
  await click('母港へ')
  expect((await pixels()) !== original).toBe(true)
  for (const [id, name] of [['hull.cruiser.player', '重巡洋艦 原型'], ['hull.battleship.basic', '戦艦 原型']] as const) {
    await click(designLabel)
    await selectHull(page, id)
    await click('母港へ')
    await expect(page.getByRole('img', { name: '旗艦 ' + name })).toBeVisible()
    await expect(image).toBeVisible()
    await page.screenshot({ path: info.outputPath(id + '.png') })
  }
  await click('設計図管理')
  await click('読込')
  await expect(page.getByRole('img', { name: '旗艦 駆逐艦 原型' })).toBeVisible()
  await expect.poll(async () => (await pixels()) === original).toBe(true)
})

test('harbor swell moves the hull and water, then stops for reduced motion', async ({ page }) => {
  const sample = () => page.locator('.port-flagship canvas').evaluate((canvas: HTMLCanvasElement) => {
    const capture = document.createElement('canvas')
    capture.width = 300
    capture.height = 60
    const context = capture.getContext('2d')!
    const strip = (y: number) => {
      context.drawImage(canvas, canvas.width * .5, canvas.height * y, canvas.width * .25, canvas.height * .11, 0, 0, 300, 60)
      return capture.toDataURL()
    }
    return { ship: strip(.44), water: strip(.8) }
  })
  const still = await sample()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect.poll(async () => {
    const moving = await sample()
    return moving.ship !== still.ship && moving.water !== still.water
  }).toBe(true)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(async () => {
    const stopped = await sample()
    return stopped.ship === still.ship && stopped.water === still.water
  }).toBe(true)
})

test('all four facilities link directly to one another and preserve the active design', async ({ page }, info) => {
  const nav = page.getByRole('navigation', { name: '施設移動' })
  const fleet = '艦隊編成', tech = '技術開発', sea = '作戦海図'
  await button(page, designLabel).click()
  await openPartShortcuts(page)
  await button(page, '主砲を1基追加').click()
  const status = page.locator('.sd-design-status span')
  const edited = await status.allTextContents()
  // This route exercises each of the twelve directed links once.
  const route = [fleet, tech, sea, designLabel, tech, fleet, sea, tech, designLabel, sea, fleet, designLabel]
  for (const [index, destination] of route.entries()) {
    if (index === 4) await page.setViewportSize({ width: 375, height: 812 })
    if (index === 9) await page.setViewportSize({ width: 844, height: 390 })
    await expect(nav.getByRole('button')).toHaveCount(4)
    await expect(nav.getByRole('button').first()).toHaveText('母港へ')
    const next = nav.getByRole('button', { name: destination, exact: true })
    await expect(next).toBeInViewport()
    await next.click()
    await expect(nav.locator('[aria-current="page"]')).toHaveText(destination)
    await expect(nav.locator('[aria-current="page"]')).toBeFocused()
    await expect(button(page, '母港へ')).toBeInViewport()
    if (destination === designLabel) await expect(status).toHaveText(edited)
    if (index === 2) await page.getByRole('combobox', { name: '進入経路' }).selectOption('flank')
    if (index === 6) await expect(page.getByRole('combobox', { name: '進入経路' })).toHaveValue('flank')
    if ([0, 3, 4, 8, 11].includes(index)) await page.screenshot({ path: info.outputPath('nav-' + index + '.png') })
  }
  await button(page, '母港へ').click()
  await expect(nav).toHaveCount(0)
  await expect(page.locator('.home-port')).toBeVisible()
})

test('direct keyboard navigation uses the destination doors and restores port focus', async ({ page }) => {
  await button(page, designLabel).click()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const nav = page.getByRole('navigation', { name: '施設移動' })
  const gate = page.locator('.dock-transition')
  for (const name of ['技術開発', '作戦海図']) {
    await nav.getByRole('button', { name }).press('Enter')
    await expect(gate.locator('strong')).toHaveText(name)
    await expect(gate).toHaveCount(0)
    await expect(nav.getByRole('heading', { name })).toBeFocused()
  }
  await page.keyboard.press('Escape')
  await expect(gate).toHaveCount(0)
  await expect(button(page, '作戦海図')).toBeFocused()
})

test('4K menus keep navigation, equipment and dialogs proportional', async ({ page }) => {
  await page.setViewportSize({ width: 3840, height: 2160 })
  const design = button(page, designLabel)
  await expect(design).toBeInViewport({ ratio: 1 })
  expect(await design.evaluate(node => node.getBoundingClientRect().width / innerWidth)).toBeGreaterThan(.18)
  await design.click()
  const inspector = page.locator('.sd-inspector')
  await expect(inspector).toHaveCount(0)
  await button(page, '手動設計').click()
  const ratio = await inspector.evaluate(node => node.getBoundingClientRect().width / innerWidth)
  expect(ratio).toBeGreaterThan(.18)
  expect(ratio).toBeLessThan(.28)
  await button(page, 'かんたん設計').click()
  const dialog = page.locator('dialog.sd-refit')
  await button(page, '補助兵装スロット2 電波探信儀I').click()
  await dialog.getByText('1基外す').click()
  await button(page, '補助兵装スロット8 空').click()
  await expect(dialog).toBeInViewport({ ratio: .99 })
  await dialog.getByRole('button', { name: /電波探信儀I/ }).click()
  await expect(page.locator('.sd-mounted-aux button').last()).toContainText('電波探信儀I')
  await page.locator('button.sd-hlg-component[aria-label^="10cm"]').first().click()
  await button(page, '兵装設定').click()
  await expect(page.locator('.sd-barrel-picker select')).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Escape')
  for (const name of ['艦隊編成', '技術開発', '作戦海図']) {
    await page.locator('.sd-stations').getByRole('button', { name }).click()
    await expect(page.locator('#sd-station-title')).toHaveText(name)
    const panel = page.locator('.sd-campaign-body')
    expect(await panel.evaluate(node => node.getBoundingClientRect().width / innerWidth)).toBeGreaterThan(.65)
    expect(await panel.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1)
  }
})
