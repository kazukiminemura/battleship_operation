import { expect, test } from '@playwright/test'
import { openPort } from './designer-helpers'

test('inspect ship equipment and independent auxiliary models without buying anything', async ({ page }, info) => {
  test.setTimeout(60000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await openPort(page)
  await page.locator('[data-panel="tech"]').click()
  await page.locator('[data-family="systems"]').click()
  const balance = page.locator('.sd-campaign-summary strong')
  const credits = await balance.innerText()
  const buttons = page.locator('button[data-equipment]')
  const viewer = page.getByRole('dialog', { name: /^艦船設備3D/ })
  const pixels = () => viewer.locator('canvas').evaluate(node => {
    const canvas = node as HTMLCanvasElement
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
    return data.reduce((sum, n, i) => i % 4 === 3 ? sum + n : sum, 0)
  })
  const tabs = ['前艦橋', '後艦橋', '煙突', '機関']
  await expect(page.locator('[data-family="engine"]')).toHaveCount(0)
  await expect(page.locator('[data-family="systems"]')).toContainText(' / 255')
  await expect(page.locator('[data-family="aux"]')).toContainText(' / 134')
  await expect(page.locator('.sd-bridge-tabs button')).toHaveText(tabs)
  for (const tab of [...tabs, '補助兵装']) {
    if (tab === '補助兵装') {
      await page.locator('[data-family="aux"]').click()
      await expect(page.locator('.sd-bridge-tabs')).toHaveCount(0)
      await page.screenshot({ path: info.outputPath('aux.png') })
    } else {
      await page.locator('.sd-bridge-tabs').getByRole('button', { name: tab, exact: true }).click()
    }
    if (tab === '機関') {
      await expect(page.locator('[data-develop^="part.funnel."]')).toHaveCount(0)
      await expect(page.locator('[data-develop^="part.boiler."]')).toHaveCount(7)
      continue
    }
    if (tab === '前艦橋' || tab === '後艦橋') {
      const cards = page.locator('.sd-bridge-models .sd-national-row')
      const ids = await cards.locator('[data-develop]').evaluateAll(nodes => nodes.map(n => n.getAttribute('data-develop')))
      expect(ids.length).toBeGreaterThan(4)
      expect(await buttons.evaluateAll(nodes => nodes.map(n => n.getAttribute('data-preview')))).toEqual(ids)
      await expect.poll(() => buttons.locator('canvas').evaluateAll(nodes => nodes.slice(0, 4).every(n =>
        (n as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, 384, 312).data.some(value => value > 0)))).toBe(true)
      await page.screenshot({ path: info.outputPath(tab === '前艦橋' ? 'bridge.png' : 'aft.png') })
    } else {
      const next = page.locator('.sd-national-row[data-preview-active="false"]').first()
      const before = await buttons.first().getAttribute('data-preview')
      await next.locator('strong').first().click()
      await expect(buttons.first()).not.toHaveAttribute('data-preview', before!)
    }
    const button = buttons.first()
    await button.click()
    const initial = await pixels()
    expect(initial).toBeGreaterThan(0)
    if (tab === '前艦橋') {
      await viewer.getByText('右回転').click()
      await expect.poll(pixels).not.toBe(initial)
      await viewer.getByText('視点を戻す').click()
      await expect.poll(pixels).toBe(initial)
    }
    await page.keyboard.press('Escape')
    await expect(button).toBeFocused()
  }
  await expect(balance).toHaveText(credits)
  expect(errors).toEqual([])
})
