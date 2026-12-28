import { expect, test, type Locator } from '@playwright/test'
import { openPort } from './designer-helpers'

test.use({ contextOptions: { reducedMotion: 'reduce' } })

test('inspect and rotate locked weapons without developing them or closing the tree', async ({ page }) => {
  test.setTimeout(60000)
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await openPort(page)
  await page.locator('[data-panel=tech]').click()
  const balance = page.locator('.sd-campaign-summary strong')
  const credits = await balance.innerText()
  const snapshot = (preview: Locator) => preview.locator('canvas').evaluate(node => {
    const canvas = node as HTMLCanvasElement
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
    return data.reduce((sum, n, i) => i % 4 === 3 ? sum + n : sum, 0)
  })
  const gun = page.locator('.sd-direct-project:has([data-reward="artillery-2.1"]) [data-preview]')
  // Thumbnails are rendered only when the preview intersects the viewport.
  await gun.scrollIntoViewIfNeeded()
  await expect.poll(() => snapshot(gun)).toBeGreaterThan(0)
  await gun.click()
  const viewer = page.locator('dialog.sd-weapon-viewer')
  await expect(viewer).toContainText('25.4cm')
  const frame = () => snapshot(viewer)
  const initial = await frame()
  expect(initial).toBeGreaterThan(0)
  await viewer.getByText('右回転').click()
  await expect.poll(frame).not.toBe(initial)
  await viewer.getByText('視点を戻す').click()
  await expect.poll(frame).toBe(initial)
  await page.keyboard.press('Escape')
  await expect(viewer).toHaveCount(0)
  await expect(gun).toBeFocused()
  await page.setViewportSize({ width: 375, height: 800 })
  for (const family of ['machinegun', 'torpedo', 'asw', 'missile', 'special', 'defense']) {
    await page.locator('[data-family=' + family + ']').click()
    const button = page.locator('.sd-national-row [data-preview]').first()
    await button.click()
    await expect(viewer).toBeVisible()
    expect(await frame()).toBeGreaterThan(0)
    expect(await viewer.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    await viewer.getByText('閉じる').click()
  }
  await expect(balance).toHaveText(credits)
  expect(errors).toEqual([])
})
