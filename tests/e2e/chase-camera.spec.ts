import { expect, test, type Page } from '@playwright/test'
import { skipOpening } from './designer-helpers'

// Allow for two full sorties or multiple WebGL resizes on software renderers.
test.describe.configure({ timeout: 60000 })

async function sortie(page: Page, first = true) {
  await expect(page.getByRole('group', { name: '敵レベル' })).toBeVisible()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  if (first) await skipOpening(page)
  await expect(page.locator('.home-port')).toHaveCount(0)
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(page.locator('#camera-toggle')).toBeVisible({ timeout: 12000 })
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await sortie(page)
})

test('V and the view button restore separate zoom levels until the next sortie', async ({ page }, info) => {
  const camera = page.locator('#camera-toggle')
  const zoom = page.locator('#zoom-reset')
  const check = async (chase: boolean, level: string) => {
    await expect(camera).toBeVisible()
    await expect(camera).toHaveText(chase ? '後方' : '俯瞰')
    await expect(camera).toHaveAttribute('aria-pressed', String(chase))
    await expect(zoom).toHaveText(level + '×')
  }
  await check(false, '1.00')
  await page.keyboard.press('Minus')
  await page.keyboard.press('Shift+v')
  await check(false, '0.90')
  await page.keyboard.down('v')
  await page.keyboard.down('v')
  await page.keyboard.up('v')
  await check(true, '1.00')
  await page.screenshot({ path: info.outputPath('chase.png') })
  for (const [button, level] of [['zoom-out', '0.50'], ['zoom-in', '2.00']] as const) {
    await page.locator('#' + button).evaluate((el: HTMLButtonElement) => {
      for (let i = 0; i < 12; i++) el.click()
    })
    await check(true, level)
  }
  await camera.click()
  await check(false, '0.90')
  await camera.press('Space')
  await check(true, '2.00')
  await page.keyboard.press('p')
  await expect(camera).toBeHidden()
  await page.keyboard.press('v')
  await page.keyboard.press('p')
  await check(true, '2.00')

  await page.keyboard.press('r')
  await expect(camera).toBeHidden()
  await sortie(page, false)
  await check(false, '1.00')
  await page.keyboard.press('v')
  await check(true, '1.00')
})

test('the sky permits zoom but never queues a shot above the horizon', async ({ page }) => {
  await page.locator('#camera-toggle').click()
  await page.evaluate(async () => {
    const { InputAdapter } = await import('/src/game/input/adapter.ts')
    const poll = InputAdapter.prototype.pollCommands
    InputAdapter.prototype.pollCommands = function (tick) {
      const commands = poll.call(this, tick)
      if (commands.some(c => c.type === 'fire.slot')) document.body.dataset.fired = 'yes'
      return commands
    }
  })
  const canvas = page.locator('#game-canvas')
  await page.keyboard.press('1')
  await page.mouse.move(640, 375)
  await expect(canvas).toHaveCSS('cursor', 'none')
  await page.mouse.click(640, 180)
  await expect(canvas).not.toHaveCSS('cursor', 'none')
  await page.mouse.wheel(0, -100)
  await expect(page.locator('#zoom-reset')).toHaveText('1.10×')
  await expect(page.locator('body')).not.toHaveAttribute('data-fired', 'yes')
  await page.mouse.click(640, 375)
  await expect(page.locator('body')).toHaveAttribute('data-fired', 'yes')
})

test.describe('touch controls', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } })
  test('camera stays clear of bridge commands, speed and the chart after rotation', async ({ page }, info) => {
    const camera = page.locator('#camera-toggle')
    for (const [width, height, chase] of [[390, 844, true], [844, 390, false], [320, 568, true], [568, 320, false]] as const) {
      await page.setViewportSize({ width, height })
      await expect(camera).toBeInViewport({ ratio: 1 })
      await camera.tap()
      await expect(camera).toHaveAttribute('aria-pressed', String(chase))
      const bounds = await camera.boundingBox()
      const { radar, top, bottom } = await page.evaluate(async () => {
        const { battleViewport } = await import('/src/game/rendering/battle-viewport.ts')
        return battleViewport(innerWidth, innerHeight)
      })
      expect(bounds!.x + bounds!.width <= width - radar - 6 || bounds!.y >= top + 5 + radar + 30).toBe(true)
      const lock = await page.locator('#target-lock').boundingBox()
      expect(lock!.y + lock!.height).toBeLessThanOrEqual(height - bottom)
      expect(lock!.x + lock!.width <= width - radar - 6 || lock!.y >= top + 5 + radar + 30).toBe(true)
      const menu = page.locator('.bridge-controls > button')
      await menu.tap()
      await expect(menu).toHaveAttribute('aria-expanded', 'true')
      await menu.tap()
      await page.locator('#combat-speed').tap()
      await page.screenshot({ path: info.outputPath('touch-view-' + width + '.png') })
    }
  })
})

test('bridge optics and target tracking survive view changes', async ({ page }, info) => {
  const lock = page.locator('#target-lock')
  await page.keyboard.press('b')
  await expect(page.locator('#bridge-view')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('1')
  await page.keyboard.press('Equal')
  await expect(page.locator('#zoom-reset')).toHaveText('1.10×')
  await page.screenshot({ path: info.outputPath('bridge.png') })
  // Put a moving enemy in detection range without waiting for the approach route.
  await page.evaluate(async () => {
    const { InputAdapter } = await import('/src/game/input/adapter.ts')
    const poll = InputAdapter.prototype.pollCommands
    InputAdapter.prototype.pollCommands = function (tick) {
      const commands = poll.call(this, tick)
      if (commands.some(c => c.type === 'fire.slot')) document.body.dataset.fired = 'yes'
      return commands
    }
    const { HUD } = await import('/src/game/ui/hud.ts')
    const render = HUD.prototype.render
    HUD.prototype.render = function (state, ...args) {
      const ship = state.entities.get('ship.player')
      const enemy = [...state.entities.values()].find(e => e.kind === 'ship' && e.team === 'enemy')
      if (ship?.kind === 'ship' && enemy?.kind === 'ship') {
        const angle = ship.angle + (document.body.dataset.crossing ? .24 : 0)
        enemy.pos = { x: ship.pos.x + 1300 * Math.cos(angle), y: ship.pos.y + 1300 * Math.sin(angle), z: 0 }
        enemy.hp = enemy.maxHp
        state.detectedByPlayer.add(enemy.id)
      }
      render.call(this, state, ...args)
    }
  })
  await page.mouse.move(640, 380)
  await expect(lock).toHaveText('解除', { timeout: 12000 })
  await page.mouse.move(820, 480)
  await page.evaluate(() => { document.body.dataset.crossing = 'true' })
  await expect(page.locator('body')).not.toHaveAttribute('data-fired', 'yes')
  for (const view of ['bridge', 'overhead', 'rear']) {
    if (view !== 'bridge') await page.keyboard.press('v')
    await expect(lock).toHaveAttribute('aria-pressed', 'true')
    await page.screenshot({ path: info.outputPath(view + '-lock.png') })
  }
  await page.locator('#bridge-view').click()
  await expect(page.locator('#zoom-reset')).toHaveText('1.10×')
  await page.mouse.click(820, 480)
  await expect(page.locator('body')).toHaveAttribute('data-fired', 'yes')
  await lock.click()
  await expect(lock).toHaveAttribute('aria-pressed', 'false')
})
