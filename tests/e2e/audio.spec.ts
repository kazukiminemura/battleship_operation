import { test, expect } from '@playwright/test'

test('audio settings persist and mute preserves independent channel levels', async ({ page }) => {
  await page.goto('/')
  await page.getByText('音設定', { exact: true }).click()
  const music = page.getByRole('slider', { name: 'BGMの音量' })
  await expect(music).toHaveValue('70')
  await music.focus()
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowRight')
  await expect(music).toHaveValue('1')
  await page.getByRole('checkbox', { name: 'すべての音を消す' }).check()
  await page.reload()
  await page.getByText('音設定', { exact: true }).click()
  await expect(page.getByRole('checkbox')).toBeChecked()
  await expect(music).toHaveValue('1')
  await expect(page.getByRole('slider', { name: '効果音の音量' })).toHaveValue('80')
  await page.getByRole('checkbox').uncheck()
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('battleship.audio-settings.v1')!))
  expect(saved).toEqual({ music: 0.01, effects: 0.8, voice: 0.9, muted: false })
})

test('combat audio follows speed, pauses with music, and stays silent when muted', async ({ page }, testInfo) => {
  test.setTimeout(60_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => {
    const NativeAudio = window.Audio
    const media: HTMLAudioElement[] = []
    ;(window as any).__testMedia = media
    window.Audio = class extends NativeAudio {
      constructor(src?: string) { super(src); media.push(this) }
    }
  })
  // Vite may add ?t=... after an edit. Importing the bare path would patch a different prototype.
  const moduleRequest = (path: string) => page.waitForRequest(request =>
    request.resourceType() === 'script' && new URL(request.url()).pathname === path)
  const [ambience, sound] = await Promise.all([
    moduleRequest('/src/game/audio/naval-ambience.ts'),
    moduleRequest('/src/game/audio/sounds.ts'),
    page.goto('/?debug=map'),
  ])
  await page.evaluate(async ({ ambienceModule, soundModule }) => {
    // Observe existing production methods; no debug API is shipped in the game.
    const { NavalAmbience } = await import(/* @vite-ignore */ ambienceModule)
    const update = NavalAmbience.prototype.update
    NavalAmbience.prototype.update = function(ship: any, active: boolean) {
      ;(window as any).__testPropulsion = { speed: ship?.speed, active }
      return update.call(this, ship, active)
    }
    const { SoundSystem } = await import(/* @vite-ignore */ soundModule)
    const pause = SoundSystem.prototype.setPaused
    SoundSystem.prototype.setPaused = function(paused: boolean) {
      ;(window as any).__testSound = this
      return pause.call(this, paused)
    }
  }, { ambienceModule: ambience.url(), soundModule: sound.url() })
  await page.locator('canvas#game-canvas').click({ position: { x: 600, y: 350 } })
  await expect.poll(() => page.evaluate(() => (window as any).__testPropulsion?.active)).toBe(true)
  await expect.poll(() => page.evaluate(() => (window as any).__testMedia.some((audio: HTMLAudioElement) =>
    audio.src.includes('black-signal.mp3') && audio.loop && !audio.paused && audio.currentTime > 0 && audio.volume > 0,
  ))).toBe(true)
  await page.keyboard.press('ArrowUp')
  await expect.poll(() => page.evaluate(() => Math.abs((window as any).__testPropulsion?.speed ?? 0))).toBeGreaterThan(0)
  await page.keyboard.press('KeyP')
  await expect.poll(() => page.evaluate(() => (window as any).__testPropulsion?.active)).toBe(false)
  await expect.poll(() => page.evaluate(() => (window as any).__testMedia.every((audio: HTMLAudioElement) => audio.paused))).toBe(true)
  await page.keyboard.press('KeyP')
  await expect.poll(() => page.evaluate(() => (window as any).__testPropulsion?.active)).toBe(true)
  await page.getByText('音設定', { exact: true }).click()
  await page.screenshot({ path: testInfo.outputPath('audio-settings.png') })
  await page.getByRole('checkbox', { name: 'すべての音を消す' }).check()
  await expect.poll(() => page.evaluate(() => Math.max(0, ...(window as any).__testMedia.filter((audio: HTMLAudioElement) => !audio.paused && !audio.ended).map((audio: HTMLAudioElement) => audio.volume)))).toBe(0)
  await expect.poll(() => page.evaluate(() => (window as any).__testSound.getEffectsDestination().gain.value)).toBeLessThan(0.0001)
  // Return to title and ensure engine/wash do not persist through the screen change.
  await page.locator('canvas#game-canvas').click({ position: { x: 700, y: 400 } })
  await page.keyboard.press('KeyR')
  await expect.poll(() => page.evaluate(() => (window as any).__testPropulsion?.active)).toBe(false)
  expect(errors).toEqual([])
})

test('button sample plays once per activation and respects mute and effects level', async ({ page }) => {
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer && Math.abs(this.buffer.duration - 0.1) < 0.0001 &&
        this.buffer.getChannelData(0).some(value => Math.abs(value) > 0.1)) {
        const root = document.documentElement
        root.dataset.clickCount = String(Number(root.dataset.clickCount ?? 0) + 1)
      }
      return start.apply(this, args)
    }
  })
  await page.goto('/')
  const count = () => page.evaluate(() => Number(document.documentElement.dataset.clickCount ?? 0))
  const settings = page.getByText('音設定', { exact: true })
  await settings.click()
  await expect.poll(count).toBe(1)
  const mute = page.getByRole('checkbox', { name: 'すべての音を消す' })
  await mute.check()
  await settings.click()
  await settings.click()
  await mute.uncheck()
  const volume = page.getByRole('slider', { name: '効果音の音量' })
  await volume.press('Home')
  await settings.click()
  await settings.click()
  expect(await count()).toBe(1)
  await volume.press('End')
  await settings.press('Enter')
  await expect.poll(count).toBe(2)
  const canvas = await page.locator('#game-canvas').boundingBox()
  if (!canvas) throw new Error('Missing start screen')
  await page.waitForTimeout(500)
  await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height * 0.67)
  await expect(page.locator('.home-port')).toBeVisible()
  await expect.poll(count).toBe(3)
  // Space distinct activations beyond SoundSystem's 35 ms duplicate suppression.
  await page.getByRole('button', { name: '艦船設計局', exact: true }).click({ delay: 75 })
  await expect.poll(count).toBe(4)
  await page.getByRole('button', { name: /取り消し/, disabled: true }).click({ force: true })
  expect(await count()).toBe(4)
  await page.getByRole('button', { name: '手動設計' }).click({ delay: 75 })
  await expect.poll(count).toBe(5)
  await page.getByRole('button', { name: '母港へ', exact: true }).click({ delay: 75 })
  await expect.poll(count).toBe(6)
  await page.locator('[data-panel="tech"]').click({ delay: 75 })
  await expect.poll(count).toBe(7)
})
