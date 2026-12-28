import { accelerateBattle } from './battle-clock'
import { skipOpening, selectHull } from './designer-helpers'
import { expect, test, type Locator } from '@playwright/test'

async function decodedIcon(button: Locator) {
  return button.locator('img').evaluate(async (image: HTMLImageElement) => {
    await image.decode()
    return image.currentSrc
  })
}

test('convoy briefing, fleet commands, damage control and smoke work on a saved ship', async ({ page }, info) => {
  test.setTimeout(60_000)
  await page.addInitScript(() => {
    localStorage.setItem('battleship-campaign-v1', JSON.stringify({ stage: 5, unlocked: 5, escorts: ['guard'] }))
    const draw = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (text.startsWith('任務開始前')) this.canvas.dataset.approach = text
      if (text.includes('輸送船') && !text.includes('特別功績')) this.canvas.dataset.convoy = text
      draw.call(this, text, x, y, maxWidth)
    }
  })
  await page.goto('/')
  await page.keyboard.press('Enter')
  await page.locator('[data-panel="sea"]').click()
  await page.getByLabel('作戦難度').selectOption('elite')
  await page.getByRole('combobox', { name: '進入経路' }).selectOption('flank')
  await expect(page.getByRole('dialog', { name: '作戦海図', exact: true })).toContainText('80%')
  await page.getByRole('button', { name: '母港へ', exact: true }).click()
  await page.locator('[data-panel="fleet"]').click()
  await expect(page.getByRole('heading', { name: '艦歴・勲章' })).toBeVisible()
  await page.getByRole('heading', { name: '図鑑' }).scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('career.png') })
  await page.getByRole('button', { name: '母港へ', exact: true }).click()
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  const canvas = page.locator('#game-canvas')
  await expect(canvas).toHaveAttribute('data-convoy', /輸送船.*30秒/)
  await page.keyboard.press('Space')
  await expect(canvas).toHaveAttribute('data-approach', /進入中・迂回/, { timeout: 15000 })
  await expect(canvas).not.toHaveAttribute('data-convoy', /輸送船.*%/)
  await page.screenshot({ path: info.outputPath('approach.png') })
  const bridge = page.getByRole('group', { name: '艦橋指令' })
  await expect(bridge).toBeVisible({ timeout: 15000 })
  const skills = bridge.getByRole('group', { name: 'スキル' })
  await expect(skills.getByRole('button')).toHaveCount(2)
  await expect(skills).toBeVisible()
  expect(await skills.boundingBox()).toMatchObject({ x: 12, y: 214, width: 240 })
  const repair = skills.getByRole('button', { name: /応急/ })
  const smoke = skills.getByRole('button', { name: /煙幕/ })
  const autoIcon = await decodedIcon(repair)
  expect(await decodedIcon(smoke)).not.toBe(autoIcon)
  const smokeFits = () => smoke.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)
  expect(await repair.boundingBox()).toMatchObject({ x: 12, y: 214, width: 240, height: 36 })
  expect(await smoke.boundingBox()).toMatchObject({ x: 12, y: 256, width: 240, height: 36 })
  await expect(smoke).toContainText('発動')
  await page.keyboard.press('g')
  await expect(bridge).toContainText('前衛')
  await bridge.getByRole('button', { name: /前衛/ }).click()
  await expect(bridge).toContainText('護衛')
  await page.keyboard.press('Shift+g')
  await expect(bridge).toContainText('僚艦1')
  await page.keyboard.press('g')
  await expect(bridge).toContainText('待機')
  await page.keyboard.press('c')
  await expect(bridge).toContainText('消火')
  const fireIcon = await decodedIcon(repair)
  expect(fireIcon).not.toBe(autoIcon)
  await page.keyboard.press('x')
  await expect(smoke).toBeDisabled()
  await expect(smoke).toContainText('展開中')
  expect(await smokeFits()).toBe(true)
  await page.screenshot({ path: info.outputPath('convoy.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  const menu = bridge.getByRole('button', { name: '指令' })
  await menu.click()
  await expect(repair.locator('img')).toBeVisible()
  expect(await smokeFits()).toBe(true)
  await bridge.getByRole('button', { name: /消火/ }).click()
  await expect(bridge).toContainText('排水')
  await menu.click()
  const pumpIcon = await decodedIcon(repair)
  await page.keyboard.press('c')
  await expect(repair).toContainText('修理')
  expect(new Set([autoIcon, fireIcon, pumpIcon, await decodedIcon(repair)]).size).toBe(4)
  await page.screenshot({ path: info.outputPath('mobile.png') })
  await page.keyboard.press('p')
  await expect(bridge).toBeHidden()
})

test('night route uses its own chart, reports kills and retains the crew on return', async ({ page }, info) => {
  test.setTimeout(90000)
  // The unattended battle only needs the final salvage report. Batch rendering,
  // keeping all 30 simulation ticks per second and the sortie transitions.
  await accelerateBattle(page, 10)
  await page.addInitScript(() => {
    localStorage.setItem('battleship-campaign-v1', JSON.stringify({
      stage: 1, unlocked: 60, laps: 1, shipClass: 'cruiser', approach: 'direct', career: { difficulty: 'night' },
      levels: { guns: 5, hull: 5, reload: 5 }, escorts: ['guard', 'torpedo', 'aa'],
    }))
    const draw = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (text.includes('双礁水道')) this.canvas.dataset.reef = text
      if (text.includes('乗員Lv.')) this.canvas.dataset.crew = text
      draw.call(this, text, x, y, maxWidth)
    }
  })
  await page.goto('/')
  await page.keyboard.press('Enter')
  // Use a second-lap cruiser to exercise victory and salvage against all eight ships.
  await page.locator('[data-panel="design"]').click()
  await selectHull(page, 'hull.cruiser.player')
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await skipOpening(page)
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  const canvas = page.locator('#game-canvas')
  await expect(canvas).toHaveAttribute('data-reef', /双礁水道/)
  await page.screenshot({ path: info.outputPath('reef.png') })
  await page.keyboard.press('Space')
  await expect(page.getByRole('group', { name: '艦橋指令' })).toBeVisible({ timeout: 10000 })
  await page.screenshot({ path: info.outputPath('channel.png') })
  await expect(canvas).toHaveAttribute('data-crew', /乗員Lv.1.*撃沈8隻/, { timeout: 65000 })
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('salvage.png') })
  await page.keyboard.press('n')
  await page.locator('[data-panel="fleet"]').click()
  await expect(page.getByRole('dialog', { name: '艦隊編成', exact: true })).toContainText('出撃 1 ／ 勝利 1')
})

test('smoke covers bow, centre and stern of a large ship until expiry', async ({ page }) => {
  await page.goto('/')
  const coverage = await page.evaluate(async () => {
    const { renderShipFires } = await import('/src/game/rendering/ship-overlays.ts')
    const { ShipWakeRenderer } = await import('/src/game/rendering/wake-renderer.ts')
    const { shipContactDimensions } = await import('/src/game/simulation/ship-contact.ts')
    const { makeShipFromTemplate } = await import('/src/game/data/masterdata.ts')
    const { initialControl, SMOKE_DURATION_TICKS } = await import('/src/game/simulation/damage-control.ts')
    const ship = makeShipFromTemplate({
      id: 'flagship', templateId: 'hull.enemy.battleship', team: 'enemy', x: 0, y: 0, angle: 0,
    })
    ship.speed = 0
    // Sample the transparent overlay independently of the sea texture and HUD.
    const canvas = document.createElement('canvas')
    canvas.width = 1000
    canvas.height = 400
    const ctx = canvas.getContext('2d')!
    const scale = 600 / shipContactDimensions(ship).length
    const project = (x: number, y: number): [number, number] => [500 + x * scale, 200 + y * scale * .5]
    const renderer = { detailedFires: new Set<string>(), shipWakeRenderer: new ShipWakeRenderer() }
    const draw = (smoke: number) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ship.damageControl = { ...initialControl(), smoke }
      renderShipFires({ ctx, project, iso: { scale, tiltFactor: .5 } }, [ship], SMOKE_DURATION_TICKS - smoke, renderer)
      return [230, 500, 770].map(x => ctx.getImageData(x, 200, 1, 1).data[3]!)
    }
    return { deployed: draw(SMOKE_DURATION_TICKS), expired: draw(0) }
  })
  expect(Math.min(...coverage.deployed)).toBeGreaterThan(128)
  expect(coverage.expired).toEqual([0, 0, 0])
})
