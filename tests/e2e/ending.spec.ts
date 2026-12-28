import { expect, test, type Page } from '@playwright/test'

async function observeMovieAudio(page: Page) {
  await page.addInitScript(() => {
    const clips = new Map<string, HTMLMediaElement>()
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      clips.set(new URL(this.src, location.href).pathname.split('/').pop()!, this)
      return play.call(this)
    }
    Object.assign(window, { movieClips: clips })
  })
}

async function expectMovieAudio(page: Page, phase: number) {
  const music = ['night-patrol', 'northbound', 'thin-line', 'silent-bearing', 'undertow', 'daybreak']
  await expect.poll(() => page.evaluate(names => names.every(name => {
    const clip = Reflect.get(window, 'movieClips').get(name) as HTMLMediaElement | undefined
    return clip && !clip.paused && !clip.muted && clip.volume > 0 && clip.currentTime > .5
  }), [`movie-${phase}.mp3`, `${music[phase - 1]}.mp3`])).toBe(true)
}

async function finishPhase(page: Page, stage: number, score = 0) {
  await page.addInitScript(stage => {
    localStorage.setItem('battleship-campaign-v1', JSON.stringify({ stage, unlocked: stage }))
  }, stage)
  // Skip the approach and simulate the last sinking. Leave the actual extraction
  // check in place until the test moves the ship into its assigned zone.
  await page.route('**/src/game/simulation/mission.ts*', async route => {
    const response = await route.fetch()
    const body = (await response.text()).replace('function beginExtraction(state) {', `function beginExtraction(state) {
      state.entryPath = []
      for (const ship of state.entities.values()) {
        if (ship.kind === 'ship' && ship.team === 'enemy') ship.destroyed = true
      }
      if (state.extraction) {
        document.documentElement.dataset.extracting = 'true'
        if (document.documentElement.dataset.arrive) {
          if (${score}) state.rush = { ...state.rush, score: ${score} }
          state.entities.get('ship.player').pos = { ...state.extraction.target }
        }
      }`)
    await route.fulfill({ response, body })
  })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  await page.keyboard.press('Space')
  await expect(page.locator('html')).toHaveAttribute('data-extracting', 'true', { timeout: 15000 })
  await expect(page.getByRole('dialog', { name: 'エンディング' })).toBeHidden()
  await expect(page.locator('dialog[data-campaign-movie]')).toHaveCount(0)
  const pending = await page.evaluate(() => JSON.parse(localStorage.getItem('battleship-campaign-v1') ?? '{}'))
  expect(pending.stage).toBe(stage)
  expect(pending.laps ?? 0).toBe(0)
  await page.evaluate(() => { document.documentElement.dataset.arrive = 'true' })
}

test('returning to title releases the results screen and its selection', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await finishPhase(page, 10)
  await expect(page.locator('dialog[data-campaign-movie]')).toBeVisible({ timeout: 18000 })
  await page.keyboard.press('Escape')
  await expect(page.locator('dialog[data-campaign-movie]')).toHaveCount(0)
  await page.evaluate(async () => {
    const { ResultsScreen } = await import('/src/game/ui/resultsscreen.ts')
    const detach = ResultsScreen.prototype.detach
    ResultsScreen.prototype.detach = function () {
      detach.call(this)
      document.documentElement.dataset.resultsDetached = 'true'
    }
  })
  await page.keyboard.press('t')
  await expect(page.getByRole('group', { name: '敵レベル' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-results-detached', 'true')
})

test('a promotion plays once after the movie and the port shows its benefits', async ({ page }, info) => {
  await finishPhase(page, 10, 70_000)
  await expect(page.locator('dialog[data-campaign-movie]')).toBeVisible({ timeout: 18000 })
  await page.keyboard.press('Escape')
  const promotion = page.locator('.promotion-banner')
  await expect(promotion).toContainText('二等水兵 → 上等兵')
  const patch = await promotion.locator('img').getAttribute('src')
  expect(patch).toMatch(/^data:image\/png/)
  await expect(promotion).toContainText('僚艦上限 4隻')
  await expect(promotion).toContainText('昇進祝い金 +800')
  await expect(promotion).toContainText('階級による指揮値 +8')
  await expect(promotion).toHaveCSS('animation-name', 'promotion-display')
  await page.waitForTimeout(1100)
  await page.screenshot({ path: info.outputPath('promotion.png') })
  await expect(promotion).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('ranks-result.png') })
  await page.keyboard.press('n')
  const rank = page.locator('.port-rank')
  await expect(rank).toContainText('上等兵')
  await expect(rank).toContainText('77,500')
  await expect(rank).toContainText('勝利手当 +4%')
  await expect(rank).toContainText('指揮 +8')
  await expect(rank.locator('.rank-patch')).toHaveAttribute('src', patch!)
  await rank.click()
  const badges = page.locator('.rank-table tbody img')
  await expect(badges).toHaveCount(19)
  expect(await badges.evaluateAll(images => new Set(images.map(img => img.getAttribute('src'))).size)).toBe(19)
  await expect(page.locator('.rank-table tr[aria-current=true] img')).toHaveAttribute('src', patch!)
  await page.screenshot({ path: info.outputPath('rank-patches.png') })
  await expect(page.locator('.rank-table tr[aria-current=true]')).toContainText('上等兵')
  await page.keyboard.press('Escape')
  await page.screenshot({ path: info.outputPath('ranks-port.png') })
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('battleship-campaign-v1')!).totalScore)).toBe(77_500)
  await page.locator('[data-panel="design"]').click()
  await page.getByRole('button', { name: '手動設計' }).click()
  await page.locator('#sd-tab-stats').click()
  await expect(page.locator('.sd-stats')).toContainText('自動射撃待ち（指揮 18）')
  await expect(page.locator('.sd-stats')).toContainText('0.83 秒')
  await expect(page.locator('[data-system="command"]')).toContainText('18 / 100')
})

test('the opening leads to the first briefing and does not repeat on returning to port', async ({ page }, info) => {
  await observeMovieAudio(page)
  await page.addInitScript(() => {
    const draw = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (text.includes('途切れた定時便')) this.canvas.dataset.briefing = text
      draw.call(this, text, x, y, maxWidth)
    }
  })
  await page.goto('/')
  await page.keyboard.press('Enter')
  const sortie = page.getByRole('button', { name: '出撃', exact: true })
  await sortie.click()
  const movie = page.locator('dialog[data-campaign-movie="1"]')
  await expect(movie).toBeVisible()
  await expect(movie.locator('p')).toContainText('宮古')
  await expectMovieAudio(page, 1)
  await expect(movie.locator('p')).toHaveCSS('opacity', '1')
  const canvas = page.locator('#game-canvas')
  await expect(canvas).not.toHaveAttribute('data-briefing', /途切れた定時便/)
  await page.screenshot({ path: info.outputPath('opening.png') })
  await page.keyboard.press('Space')
  await expect(movie).toBeHidden()
  await expect(canvas).toHaveAttribute('data-briefing', /第1話.*途切れた定時便/)
  expect(await page.evaluate(() => Reflect.get(window, 'movieClips').get('movie-1.mp3').paused)).toBe(true)
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.locator('.home-port')).toBeVisible()
  await sortie.click()
  await expect(page.locator('.home-port')).toHaveCount(0)
  await expect(movie).toBeHidden()
})

for (const [stage, phase, cue] of [
  [10, 2, '港長'], [20, 3, '鳴門'], [30, 4, '通学船'], [40, 5, '疾風'], [50, 6, '天蓋'],
] as const) test(`stage ${stage} victory plays phase ${phase} before continuing to stage ${stage + 1}`, async ({ page }, info) => {
  test.setTimeout(60000)
  await observeMovieAudio(page)
  if (stage === 40) await page.emulateMedia({ reducedMotion: 'reduce' })
  await finishPhase(page, stage)
  const movie = page.locator(`dialog[data-campaign-movie="${phase}"]`)
  await expect(movie).toBeVisible({ timeout: 18000 })
  await expect(movie.locator('p')).toContainText(cue)
  await expectMovieAudio(page, phase)
  await expect(movie.locator('p')).toHaveCSS('opacity', '1')
  const progress = await page.evaluate(() => JSON.parse(localStorage.getItem('battleship-campaign-v1')!))
  expect(progress).toMatchObject({ stage: stage + 1, unlocked: stage + 1 })
  await page.keyboard.press('n')
  await expect(movie).toBeVisible()
  await page.screenshot({ path: info.outputPath(`phase-${phase}.png`) })
  if (stage === 50) {
    await expect(movie.locator('section')).toBeVisible({ timeout: 17000 })
    await expect(movie.locator('section')).toContainText('帰港船団')
  } else {
    await page.keyboard.press('Escape')
  }
  await expect(movie).toBeHidden()
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  await page.keyboard.press('n')
  await expect(page.locator('.home-port')).toBeVisible({ timeout: 10000 })
})

test('final victory shows the ending and credits before the next lap', async ({ page }, testInfo) => {
  await finishPhase(page, 60)
  const ending = page.getByRole('dialog', { name: 'エンディング' })
  await expect(ending).toBeVisible({ timeout: 18000 })
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  await expect(ending.getByText('全便、定刻どおり。')).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('ending.png'), animations: 'disabled' })
  await page.keyboard.press('n')
  await page.keyboard.press('Enter')
  await expect(ending.locator('#music-credit')).toHaveText('OpenAI Sound')
  await page.setViewportSize({ width: 375, height: 667 })
  await page.screenshot({ path: testInfo.outputPath('credits.png'), animations: 'disabled' })
  const done = ending.getByRole('button', { name: '戦果を見る' })
  await expect(done).toBeInViewport()
  await done.click()
  await expect(ending).toBeHidden()
  await page.screenshot({ path: testInfo.outputPath('results.png') })
  await page.keyboard.press('n')
  await expect(page.getByRole('button', { name: '出撃', exact: true })).toBeVisible({ timeout: 10000 })
  const progress = await page.evaluate(() => JSON.parse(localStorage.getItem('battleship-campaign-v1')!))
  expect(progress).toMatchObject({ laps: 1, stage: 1 })
})
