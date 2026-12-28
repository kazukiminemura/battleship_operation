import { expect, test } from '@playwright/test'
import { openPort } from './designer-helpers'

test.use({ contextOptions: { reducedMotion: 'reduce' } })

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
  for (const tab of [...tabs, '大型煙突', '補助兵装']) {
    if (tab === '補助兵装') {
      await page.locator('[data-family="aux"]').click()
      await expect(page.locator('.sd-bridge-tabs')).toHaveCount(0)
      const groups = page.getByRole('group', { name: '補助兵装の分類' }).getByRole('button')
      const ids = new Set<string>()
      for (const group of await groups.all()) {
        await group.click()
        const cards = page.locator('.sd-national-row')
        const models = await cards.evaluateAll(nodes => nodes.map(node => [
          node.querySelector('[data-develop]')?.getAttribute('data-develop'),
          node.querySelector('[data-preview]')?.getAttribute('data-preview'),
        ]))
        for (const [level, model] of models) {
          expect(model).toBe(level)
          ids.add(model!)
        }
      }
      expect(ids.size).toBe(134)
      await groups.first().click()
      await buttons.first().scrollIntoViewIfNeeded()
    } else if (tab === '大型煙突') {
      await page.locator('.sd-bridge-tabs').getByRole('button', { name: '煙突' }).click()
      await page.getByRole('group', { name: '煙突の大きさ' }).getByRole('button', { name: tab }).click()
    } else {
      await page.locator('.sd-bridge-tabs').getByRole('button', { name: tab, exact: true }).click()
    }
    if (tab === '機関') {
      await expect(page.locator('[data-develop^="part.funnel."]')).toHaveCount(0)
      await expect(page.locator('[data-develop^="part.boiler."]')).toHaveCount(7)
      await expect(buttons).toHaveCount(24)
    }
    const funnel = tab.endsWith('煙突')
    const cards = page.locator('.sd-bridge-models .sd-national-row')
    const ids = await cards.locator('[data-develop]').evaluateAll(nodes => nodes.map(n => n.getAttribute('data-develop')))
    if (funnel) {
      expect(ids).toHaveLength(28)
      const size = tab === '煙突' ? 'small' : 'large'
      expect(ids.every(id => id?.startsWith('part.funnel.' + size))).toBe(true)
    } else expect(ids.length).toBeGreaterThan(4)
    expect(await buttons.evaluateAll(nodes => nodes.map(n => n.getAttribute('data-preview')))).toEqual(ids)
    await expect.poll(() => buttons.locator('canvas').evaluateAll(nodes => nodes.slice(0, 4).every(n =>
      (n as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, 384, 312).data.some(value => value > 0)))).toBe(true)
    const file = { 前艦橋: 'bridge', 後艦橋: 'aft', 機関: 'engine', 補助兵装: 'aux', 煙突: 'small', 大型煙突: 'large' }
    await page.screenshot({ path: info.outputPath(file[tab as keyof typeof file] + '.png') })
    const button = buttons.first()
    await button.click()
    const initial = await pixels()
    expect(initial).toBeGreaterThan(0)
    if (tab === '前艦橋' || tab === '機関' || tab === '補助兵装' || funnel) {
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
