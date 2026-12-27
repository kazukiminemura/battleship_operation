import { skipOpening } from './designer-helpers'
import { expect, test, type Page } from '@playwright/test'

test('title renders a muted loop, pauses in design and respects reduced motion', async ({ page }) => {
  await page.addInitScript(() => {
    const draw = CanvasRenderingContext2D.prototype.drawImage
    CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
      const source = args[0]
      if (this.canvas.id === 'game-canvas') {
        if (source instanceof HTMLVideoElement) {
          Object.assign(window, { titleFilm: source })
          this.canvas.dataset.background = 'film'
        } else if (source instanceof HTMLImageElement && source.src.endsWith('broadside.webp')) {
          this.canvas.dataset.background = 'still'
        }
      }
      Reflect.apply(draw, this, args)
    }
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const canvas = page.locator('#game-canvas')
  await expect(canvas).toHaveAttribute('data-background', 'still')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(canvas).toHaveAttribute('data-background', 'film')
  const film = await page.evaluateHandle(() => (window as unknown as { titleFilm: HTMLVideoElement }).titleFilm)
  await expect.poll(() => film.evaluate(v => v.muted && v.loop && !v.error && v.currentTime > 1)).toBe(true)
  // Simulate a decoder failure after a successful start.
  await film.evaluate(v => v.dispatchEvent(new Event('error')))
  await expect.poll(() => film.evaluate(v =>
    v.currentSrc.endsWith('.mp4') && !v.error && v.currentTime > 1)).toBe(true)
  await page.keyboard.press('Enter')
  await expect(page.locator('.home-port')).toBeVisible()
  expect(await film.evaluate(v => v.paused)).toBe(true)
  await page.getByRole('button', { name: 'タイトルへ' }).click()
  await expect.poll(() => film.evaluate(v => v.paused)).toBe(false)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(canvas).toHaveAttribute('data-background', 'still')
})

test('dock doors close from opposite sides and Space skips without deploying', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await page.keyboard.press('Space')
  const gate = page.locator('.dock-transition')
  await expect(gate).toBeVisible()
  const offsets = await gate.evaluate(dialog => {
    for (const animation of dialog.getAnimations({ subtree: true })) {
      animation.pause()
      animation.currentTime = 120
    }
    return Array.from(dialog.querySelectorAll('.dock-door'), door => {
      const bounds = door.getBoundingClientRect()
      return bounds.x - (door === dialog.firstElementChild ? 0 : innerWidth / 2)
    })
  })
  expect(offsets[0]).toBeLessThan(0)
  expect(offsets[1]).toBeGreaterThan(0)
  await page.keyboard.press('Space')
  await expect(gate).toHaveCount(0)
  await expect(page.locator('.home-port')).toBeVisible()
})

test('reduced motion bypasses dock doors', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  await expect(page.locator('.home-port')).toBeVisible()
})

async function monitorDoors(page: Page) {
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      const durationMs = Math.round((this.buffer?.duration ?? 0) * 1000)
      if (durationMs === 572 || durationMs === 890) {
        document.body.dataset.doors = (document.body.dataset.doors ?? '') + (durationMs === 572 ? 'C' : 'O')
      }
      start.apply(this, args)
    }
  })
}

test('leaving paused combat plays both doors once', async ({ page }) => {
  await monitorDoors(page)
  await page.goto('/?debug=map')
  await page.keyboard.press('p')
  await expect(page.locator('#combat-zoom')).toBeHidden()
  await page.keyboard.press('Alt+t')
  await expect(page.locator('.dock-transition strong')).toHaveText('タイトル')
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  await expect(page.locator('body')).toHaveAttribute('data-doors', 'CO')
})

test('dock impacts play once per direction and stay silent when muted or skipped', async ({ page }) => {
  await monitorDoors(page)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  const port = page.locator('.home-port')
  const back = async () => {
    await expect(page.locator('.dock-transition')).toHaveCount(0)
    await page.getByRole('button', { name: 'タイトルへ' }).click()
    await expect(port).toHaveCount(0)
    await expect(page.locator('.dock-transition')).toHaveCount(0)
  }
  await page.keyboard.press('Enter')
  await expect(port).toBeVisible()
  await expect(page.locator('body')).toHaveAttribute('data-doors', 'CO')
  await back()
  await expect(page.locator('body')).toHaveAttribute('data-doors', 'COCO')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(port).toBeVisible()
  await expect(page.locator('body')).toHaveAttribute('data-doors', 'COCO')
  await back()
  const settings = page.getByText('音設定', { exact: true })
  await settings.click()
  await page.getByRole('checkbox', { name: 'すべての音を消す' }).check()
  await settings.click()
  await page.locator('#game-canvas').click({ position: { x: 640, y: 480 } })
  await expect(port).toBeVisible()
  await expect(page.locator('body')).toHaveAttribute('data-doors', 'COCOCO')
})

test('each port facility opens under the doors and returns through them', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  const gate = page.locator('.dock-transition')
  await page.keyboard.press('Enter')
  await expect(page.locator('.home-port')).toBeVisible()
  await expect(gate).toHaveCount(0)
  for (const name of ['艦船設計局', '艦隊編成', '技術開発', '作戦海図']) {
    const station = page.getByRole('button', { name, exact: true })
    await station.click()
    await expect(gate.locator('strong')).toHaveText(name)
    if (name === '艦隊編成') {
      await gate.evaluate(el => {
        for (const animation of el.getAnimations({ subtree: true })) {
          animation.pause()
          animation.currentTime = 360
        }
      })
      await page.screenshot({ path: info.outputPath('fleet-door.png') })
      await gate.evaluate(el => el.getAnimations({ subtree: true }).forEach(animation => animation.play()))
    }
    await expect(gate).toHaveCount(0)
    await page.getByRole('button', { name: '母港へ', exact: true }).click()
    await expect(gate.locator('strong')).toHaveText('母港')
    await page.keyboard.press('Space')
    await expect(gate).toHaveCount(0)
    await expect(station).toBeVisible()
    if (name !== '艦船設計局') await expect(station).toBeFocused()
  }
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await skipOpening(page)
  await expect(gate.locator('strong')).toHaveText('作戦説明')
  await page.keyboard.press('Enter')
  await expect(gate).toHaveCount(0)
  await page.keyboard.press('Space')
  await expect(gate.locator('strong')).toHaveText('出撃')
  await expect(gate).toHaveCount(0)
})
