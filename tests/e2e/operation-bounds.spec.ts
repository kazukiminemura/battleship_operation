import { accelerateBattle } from './battle-clock'
import { expect, test } from '@playwright/test'

test('entry guidance gives way to the defense boundary on the chart, sea and touch HUD', async ({ page }, info) => {
  // Cover the 24 km approach in fixed ticks, independent of Chromium's frame rate.
  test.setTimeout(105000)
  await accelerateBattle(page, 0.5)
  await page.addInitScript(() => {
    localStorage.setItem('battleship-campaign-v1', JSON.stringify({ stage: 9, unlocked: 9, escorts: ['guard'] }))
    const proto = CanvasRenderingContext2D.prototype
    const ellipse = proto.ellipse, text = proto.fillText
    let radius = 0
    proto.ellipse = function (...args) {
      if (this.canvas.id === 'game-canvas' && args[2] > args[3]) radius = args[2]
      ellipse.apply(this, args)
    }
    proto.fillText = function (label, x, y, width) {
      if (label.startsWith('任務開始前')) this.canvas.dataset.entry = label
      if (label.startsWith('次点 ')) this.canvas.dataset.waypoint = label
      if (label === '防衛範囲 900m') {
        // Resume real time before combat can end during zoom and resize checks.
        Object.assign(window, { fast: false })
        this.canvas.dataset.defense = String(radius)
      }
      text.call(this, label, x, y, width)
    }
  })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  const canvas = page.locator('#game-canvas')
  await expect.poll(() => canvas.evaluate((c: HTMLCanvasElement) => {
    const { width, height } = c
    const data = c.getContext('2d')!.getImageData(width * .67, height * .32, width * .27, height * .25).data
    let pixels = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] === 114 && data[i + 1] === 247 && data[i + 2] === 230) pixels++
    }
    return pixels
  })).toBeGreaterThan(2)
  await page.screenshot({ path: info.outputPath('briefing.png') })
  await page.keyboard.press('Space')
  await expect(page.getByRole('group', { name: '艦橋指令' })).toBeVisible({ timeout: 10000 })
  const radius = async () => Number(await canvas.getAttribute('data-defense'))
  await expect(canvas).toHaveAttribute('data-entry', /進入中/)
  await expect(canvas).toHaveAttribute('data-waypoint', /[0-9]k?m/)
  expect(await radius()).toBe(0)
  await page.screenshot({ path: info.outputPath('entry.png') })
  await expect.poll(radius, { timeout: 75000 }).toBeGreaterThan(0)
  await page.screenshot({ path: info.outputPath('defense.png') })
  const before = await radius()
  await page.getByRole('button', { name: '戦場を拡大' }).click()
  await expect.poll(radius).toBeCloseTo(before * 1.1, 1)
  await page.setViewportSize({ width: 390, height: 844 })
  await canvas.evaluate(c => delete c.dataset.defense)
  await expect.poll(radius).toBeGreaterThan(0)
  await page.screenshot({ path: info.outputPath('defense-touch.png') })
})

test('second chapter warns about the upgraded patrol before deployment', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('battleship-campaign-v1', JSON.stringify({ stage: 12, unlocked: 12 }))
    const text = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (label, x, y, width) {
      if (label.includes('20.3cm')) this.canvas.dataset.rangeWarning = label
      text.call(this, label, x, y, width)
    }
  })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await expect(page.locator('#game-canvas')).toHaveAttribute('data-range-warning', /20\.3cm/)
})
