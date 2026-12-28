import { expect, test } from '@playwright/test'

test('only sunk ships unlock interactive fleet archive models', async ({ page }, info) => {
  await page.addInitScript(() => {
    localStorage.setItem('battleship-campaign-v1', JSON.stringify({
      stage: 20, unlocked: 20, career: { enemies: ['hull.enemy.boat', '疾風', '天蓋', '大和城'] },
    }))
  })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.locator('[data-panel="fleet"]').click()
  const summary = page.locator('summary').filter({ hasText: '撃沈した敵艦' })
  await summary.click()
  const cards = page.locator('.sd-enemy-cards')
  await expect(cards.locator('canvas')).toHaveCount(4)
  await expect(cards.locator('[data-preview="hull.enemy.patrol"]')).toHaveCount(0)
  for (const name of ['高速ボート', '疾風', '天蓋', '大和城']) {
    const card = cards.getByRole('button', { name: '3Dで見る　' + name })
    await card.scrollIntoViewIfNeeded()
    await expect.poll(() => card.locator('canvas').evaluate((c: HTMLCanvasElement) =>
      c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.some(v => v > 0))).toBe(true)
    await card.click()
    const viewer = page.getByRole('dialog', { name: '船体3D　' + name })
    const image = () => viewer.locator('canvas').evaluate((c: HTMLCanvasElement) => c.toDataURL())
    const before = await image()
    await viewer.getByText('右回転').click()
    expect(await image() !== before).toBe(true)
    await viewer.getByText('視点を戻す').click()
    await viewer.screenshot({ path: info.outputPath(name + '.png') })
    await viewer.getByText('閉じる').click()
    await expect(card).toBeFocused()
  }
  await summary.click()
  await expect(cards).toHaveCount(0)
})
