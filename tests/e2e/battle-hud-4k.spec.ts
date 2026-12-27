import { expect, test } from '@playwright/test'

test('4K battle controls respond at the positions of the enlarged labels', async ({ page }) => {
  test.setTimeout(60_000) // Software rendering at 4K can take over 30 seconds.
  await page.setViewportSize({ width: 3840, height: 2160 })
  // Measure the painted labels independently of the game's hit regions.
  await page.addInitScript(() => {
    const draw = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (this.canvas.id === 'game-canvas' && (String(text).endsWith(' NAV') || text === '一時停止 P' || text === '再開')) {
        const rect = this.canvas.getBoundingClientRect()
        const transform = this.getTransform()
        const point = transform.transformPoint({ x, y })
        const key = text.endsWith(' NAV') ? 'helm' : text === '再開' ? 'resume' : 'pause'
        this.canvas.dataset[key] = JSON.stringify({
          x: rect.left + point.x * rect.width / this.canvas.width,
          y: rect.top + point.y * rect.height / this.canvas.height,
          width: this.measureText(text).width * transform.a * rect.width / this.canvas.width,
          text,
        })
      }
      draw.call(this, text, x, y, maxWidth)
    }
  })
  await page.goto('/?debug=map')
  const canvas = page.locator('#game-canvas')
  const zoom = page.getByRole('group', { name: '戦場ズーム' })
  const smoke = page.getByRole('button', { name: /煙幕/ })
  await expect(zoom).toBeInViewport({ ratio: 1 })
  await expect(smoke).toBeInViewport({ ratio: 1 })
  for (const control of [zoom, smoke]) {
    expect(await control.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThan(60)
  }
  await smoke.click()
  await expect(smoke).toBeDisabled()

  const readLabel = async (attribute: string) => {
    await expect(canvas).toHaveAttribute(attribute, /.+/)
    return JSON.parse(await canvas.getAttribute(attribute) ?? '{}')
  }
  const helm = await readLabel('data-helm')
  expect(helm.width).toBeGreaterThan(120)
  await page.mouse.click(helm.x, helm.y)
  await expect(canvas).toHaveAttribute('data-helm', helm.text.includes('AUTO') ? /MAN NAV/ : /AUTO NAV/)

  const pause = await readLabel('data-pause')
  expect(pause.y).toBeLessThan(2160 - 35)
  await page.mouse.click(pause.x, pause.y)
  await expect(zoom).toBeHidden()
  const resume = await readLabel('data-resume')
  await page.mouse.click(resume.x, resume.y)
  await expect(zoom).toBeVisible()
})
