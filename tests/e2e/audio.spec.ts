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

test('combat has no continuous engine tone, pauses with music, and stays silent when muted', async ({ page }, testInfo) => {
  test.setTimeout(60_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => {
    // Short cues schedule their stop immediately. Continuous engines never did.
    const running = new Set<OscillatorNode>()
    const start = OscillatorNode.prototype.start
    const stop = OscillatorNode.prototype.stop
    OscillatorNode.prototype.start = function (when) {
      running.add(this)
      start.call(this, when)
    }
    OscillatorNode.prototype.stop = function (when) {
      running.delete(this)
      stop.call(this, when)
    }
    Object.defineProperty(window, 'continuousTones', { get: () => running.size })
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
  const [sound, music] = await Promise.all([
    moduleRequest('/src/game/audio/sounds.ts'),
    moduleRequest('/src/game/audio/music-tracks.ts'),
    page.goto('/?debug=map'),
  ])
  const continuousTones = () => page.evaluate(() => Reflect.get(window, 'continuousTones'))
  await page.evaluate(async ({ soundModule }) => {
    const { SoundSystem } = await import(/* @vite-ignore */ soundModule)
    const pause = SoundSystem.prototype.setPaused
    SoundSystem.prototype.setPaused = function(paused: boolean) {
      ;(window as any).__testSound = this
      return pause.call(this, paused)
    }
  }, { soundModule: sound.url() })
  await page.locator('canvas#game-canvas').click({ position: { x: 600, y: 350 } })
  await expect.poll(() => page.evaluate(() => (window as any).__testSound?.paused)).toBe(false)
  // The debug fleet may already be fighting by the time the click unlocks audio.
  // Check the discovery cue and allow only that cue or stage 99's battle track.
  const bossTracks = await page.evaluate(async url => {
    const { BGM_TRACKS, bossTrackIndex } = await import(/* @vite-ignore */ url)
    return [BGM_TRACKS.boss.urls[0], BGM_TRACKS.bossBattle.urls[bossTrackIndex(99)]]
      .map(track => new URL(track, location.href).href)
  }, music.url())
  await expect.poll(() => page.evaluate(tracks => {
    const media: HTMLAudioElement[] = (window as any).__testMedia
    return media.some(audio => audio.src === tracks[0]) && media.some(audio =>
      tracks.includes(audio.src) && audio.loop && !audio.paused && audio.currentTime > 0 && audio.volume > 0)
  }, bossTracks)).toBe(true)
  await page.keyboard.press('ArrowUp')
  expect(await continuousTones()).toBe(0)
  await page.keyboard.press('KeyP')
  expect(await continuousTones()).toBe(0)
  await expect.poll(() => page.evaluate(() => (window as any).__testMedia.every((audio: HTMLAudioElement) => audio.paused))).toBe(true)
  await page.keyboard.press('KeyP')
  await expect.poll(() => page.evaluate(() => (window as any).__testSound?.paused)).toBe(false)
  await page.getByText('音設定', { exact: true }).click()
  await page.screenshot({ path: testInfo.outputPath('audio-settings.png') })
  await page.getByRole('checkbox', { name: 'すべての音を消す' }).check()
  await expect.poll(() => page.evaluate(() => Math.max(0, ...(window as any).__testMedia.filter((audio: HTMLAudioElement) => !audio.paused && !audio.ended).map((audio: HTMLAudioElement) => audio.volume)))).toBe(0)
  await expect.poll(() => page.evaluate(() => (window as any).__testSound.getEffectsDestination().gain.value)).toBeLessThan(0.0001)
  // Returning to title must not start a continuous tone either.
  await page.locator('canvas#game-canvas').click({ position: { x: 700, y: 400 } })
  await page.keyboard.press('KeyR')
  expect(await continuousTones()).toBe(0)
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
  await page.getByRole('button', { name: '艦船設計', exact: true }).click({ delay: 75 })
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
