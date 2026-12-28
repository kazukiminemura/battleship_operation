import { expect, test } from '@playwright/test'

test('the wave cannon can be selected and fired manually from the first exercise slot', async ({ page }) => {
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer?.duration === 7) {
        const key = (args[1] ?? 0) >= 1.2 ? 'waveReleaseSound' : 'waveChargeSound'
        document.body.dataset[key] = 'true'
      }
      start.apply(this, args)
    }
  })
  const renderer = page.waitForResponse(response => new URL(response.url()).pathname === '/src/game/rendering/canvas.ts')
  await page.goto('/')
  await page.getByRole('button', { name: '艦隊演習' }).click()
  await page.getByRole('spinbutton', { name: /合計艦数/ }).fill('2')
  const wave = page.getByRole('checkbox', { name: /波動砲/ })
  await expect(wave).not.toBeChecked()
  await wave.check()
  await page.evaluate(async url => {
    const { CanvasRenderer }: typeof import('/src/game/rendering/canvas.ts') = await import(url)
    const record = CanvasRenderer.prototype.recordEffects
    CanvasRenderer.prototype.recordEffects = function (state) {
      const player = state.entities.get('ship.player')
      if (player?.kind === 'ship' && player.weapons[0]?.id === 'weapon.gun.wave') {
        const { x, y } = player.pos
        document.body.dataset.bowTarget = JSON.stringify(this.w2s(
          x + 1500 * Math.cos(player.angle), y + 1500 * Math.sin(player.angle)))
        document.body.dataset.waveAmmo = String(player.weapons[0].ammo)
        if (player.weapons[0].waveCharge) {
          document.body.dataset.waveCharging = 'true'
          if (player.speed !== 0 || player.vel.x || player.vel.y) document.body.dataset.waveDrift = 'true'
        }
        if (player.weapons[0].waveBeam) document.body.dataset.waveBeam = 'true'
        if (state.eventLog.some(e => e.type === 'weapon.fired' && e.weaponId === 'weapon.gun.wave' && e.sourceId === player.id)) {
          document.body.dataset.waveFired = 'true'
        }
      }
      return record.call(this, state)
    }
  }, (await renderer).url())
  await page.getByRole('button', { name: '演習開始' }).click()
  const body = page.locator('body')
  await expect(body).toHaveAttribute('data-wave-ammo', '144', { timeout: 20000 })
  await page.keyboard.press('1')
  const [x, y] = await body.evaluate(node => JSON.parse(node.dataset.bowTarget!) as [number, number])
  await page.mouse.move(x, y)
  await page.mouse.click(x, y)
  await expect(body).toHaveAttribute('data-wave-charging', 'true', { timeout: 10000 })
  await expect(body).toHaveAttribute('data-wave-fired', 'true', { timeout: 10000 })
  await expect(body).toHaveAttribute('data-wave-beam', 'true')
  await expect(body).toHaveAttribute('data-wave-charge-sound', 'true')
  await expect(body).toHaveAttribute('data-wave-release-sound', 'true')
  expect(await body.getAttribute('data-wave-drift')).toBeNull()
  await expect(body).toHaveAttribute('data-wave-ammo', '143')
})

test('title exercise accepts up to 300 ships and returns without campaign rewards', async ({ page }, info) => {
  await page.goto('/')
  const enter = page.getByRole('button', { name: '艦隊演習' })
  await enter.click()
  const count = page.getByRole('spinbutton', { name: /合計艦数/ })
  await expect(count).toHaveValue('300')
  await count.fill('301')
  await page.getByRole('button', { name: '演習開始' }).click()
  await expect(count).toBeVisible()
  await count.fill('300')
  await expect(page.getByRole('dialog')).toContainText('敵299隻')
  await page.screenshot({ path: info.outputPath('exercise.png') })
  const save = () => page.evaluate(() => localStorage.getItem('battleship-campaign-v1'))
  const before = await save()
  await count.press('Enter')
  await expect(page.locator('#debug-fps')).toHaveText(/\d+\.\d FPS/, { timeout: 20000 })
  await expect(enter).toBeHidden()
  await page.keyboard.press('Control+Shift+KeyD')
  await expect(enter).toBeVisible()
  expect(await save()).toEqual(before)
})

test('title actions stay separated and clickable at 4K and after resizing', async ({ page }, info) => {
  await page.setViewportSize({ width: 3840, height: 2160 })
  await page.goto('/')
  const reset = page.locator('#game-reset')
  const exercise = page.locator('#fleet-exercise')
  for (const [width, height] of [[3840, 2160], [2560, 1440], [1280, 720], [375, 812]] as const) {
    await page.setViewportSize({ width, height })
    await expect(reset).toBeInViewport({ ratio: 1 })
    await expect(exercise).toBeInViewport({ ratio: 1 })
    const a = (await reset.boundingBox())!
    const b = (await exercise.boundingBox())!
    expect(b.y - a.y - a.height).toBeGreaterThanOrEqual(7)
    expect(b.height).toBeCloseTo(a.height, 0)
    if (width === 3840) {
      expect(a.height).toBeGreaterThanOrEqual(88)
      await page.locator('.title-actions').screenshot({ path: info.outputPath('title-4k.png') })
      for (const action of [reset, exercise]) {
        await action.click()
        await expect(page.getByRole('dialog')).toBeVisible()
        await page.keyboard.press('Escape')
      }
    }
  }
})
