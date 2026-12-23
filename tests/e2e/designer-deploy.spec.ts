import { test, expect, type Page } from '@playwright/test'

/**
 * The floating audio settings panel is fixed to the top-right corner, where the
 * ship designer keeps its header actions. Regression: the panel used to cover
 * 艦種変更 / 出撃 so a mouse user could not sortie from the designer.
 */
async function openDesigner(page: Page): Promise<void> {
  await page.goto('/')
  const canvas = page.locator('canvas#game-canvas')
  await expect(canvas).toBeVisible()
  // The start screen publishes its BATTLE START region on the first rendered frame.
  await page.waitForTimeout(500)
  const box = await canvas.boundingBox()
  if (!box) throw new Error('Start canvas has no bounds')
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.67)
  await expect(page.locator('.sd-root')).toBeVisible()
}

test('deploy stays clickable while the audio panel is present', async ({ page }) => {
  await openDesigner(page)
  await expect(page.locator('.sd-ship-card-class')).toHaveText(['駆逐艦 I型', '巡洋艦 I型', '戦艦 I型'])
  await page.locator('.sd-ship-card').first().click()
  await expect(page.locator('.sd-hull-tab')).toHaveCount(0)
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
  await page.getByRole('button', { name: 'タイトルへ' }).click()
  await expect(page.locator('.sd-root')).toHaveCount(0)
})

for (const name of ['駆逐艦 I型', '巡洋艦 I型', '戦艦 I型']) {
  test(`${name} elevation has a raised stern and a continuous underwater bow`, async ({ page }) => {
    await openDesigner(page)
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
  await openDesigner(page)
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
  await openDesigner(page)
  await page.locator('.sd-ship-card').filter({ hasText: '戦艦 I型' }).click()
  await expect(page.locator('.sd-hull-tab')).toHaveCount(0)
  const mounts = page.locator('button.sd-hlg-component--weapon')
  await expect(mounts).toHaveCount(17)
  // Empty plan cell between the two icons, within the 46 cm gun housings.
  const forward = mounts.first()
  const forwardBox = await forward.boundingBox()
  const aftBox = await mounts.nth(2).boundingBox()
  if (!forwardBox || !aftBox) throw new Error('Missing main battery')
  expect(forwardBox.x).toBeGreaterThan(aftBox.x)
  const gap = page.locator('.sd-hlg-cell[aria-label="15,58"]')
  await gap.hover()
  await expect(page.locator('.sd-hlg-placement-ghost--invalid')).toBeVisible()
  await gap.click()
  await expect(page.locator('#sd-toast')).toContainText('干渉')
  await expect(mounts).toHaveCount(17)
  await page.getByRole('button', { name: '配置を終了' }).click()
  await forward.click()
  await page.getByRole('button', { name: '艦首へ移動' }).click()
  await expect.poll(async () => (await forward.boundingBox())?.x ?? 0).toBeGreaterThan(forwardBox.x)
})
test('weapon family search accepts full-width input and reveals matching mounts', async ({ page }) => {
  await openDesigner(page)
  await page.locator('.sd-ship-card').last().click()
  const search = page.getByRole('searchbox')
  const group = page.getByRole('button', { name: /光学兵装/ })
  await expect(group).toHaveAttribute('aria-expanded', 'false')
  await search.fill('光学兵装')
  await expect(group).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByText('パルスレーザー', { exact: true })).toBeVisible()
  await search.fill('４６ｃｍ ６５口径')
  const gun = page.locator('button.sd-hlg-part', { hasText: '46cm 65口径砲' })
  await expect(gun).toHaveAttribute('title', /射程/)
  await gun.click()
  await expect(gun).toHaveClass(/sd-hlg-part--active/)
})
