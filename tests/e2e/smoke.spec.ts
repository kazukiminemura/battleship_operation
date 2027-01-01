import { test, expect } from '@playwright/test'

test.describe('touch combat controls', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test('sea edges steer without firing and the center still fires', async ({ page }) => {
    await page.goto('/?debug=map')
    const auto = page.locator('#auto')
    await expect(auto).toBeVisible()
    const session = await page.context().newCDPSession(page)
    const clicks = await page.evaluateHandle(() => {
      const events: number[] = []
      document.querySelector('canvas#game-canvas')!.addEventListener('click', () => events.push(1))
      return events
    })
    for (const [x, id] of [[45, 'left'], [345, 'right']] as const) {
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: 350 }] })
      await expect(page.locator('#' + id)).toHaveClass(/turning/)
      await expect(auto).toHaveAttribute('aria-pressed', 'false')
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await expect(page.locator('#' + id)).not.toHaveClass(/turning/)
      await auto.tap()
      await expect(auto).toHaveAttribute('aria-pressed', 'true')
    }
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart', touchPoints: [{ x: 40, y: 350 }, { x: 350, y: 350 }],
    })
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(auto).toHaveAttribute('aria-pressed', 'true')
    expect(await clicks.jsonValue()).toHaveLength(0)
    await page.touchscreen.tap(195, 350)
    expect(await clicks.jsonValue()).toHaveLength(1)
  })

  test('cycles weapons without taking the helm and changes speed manually', async ({ page }) => {
    await page.goto('/?debug=map')
    const button = (name: string) => page.getByRole('button', { name })
    const weapon = page.locator('#weapon-slot')
    const speed = page.locator('#speed-level')
    await expect(weapon).toHaveText('1 主砲')
    await button('前の武器').tap()
    await expect(weapon).toHaveText('8 誘導')
    await button('次の武器').tap()
    await expect(weapon).toHaveText('1 主砲')
    await expect(button('自動操舵')).toHaveAttribute('aria-pressed', 'true')

    for (let i = 0; i < 4; i++) await button('減速').tap()
    await expect(button('自動操舵')).toHaveAttribute('aria-pressed', 'false')
    await expect(speed).toHaveText('後退')
    await page.setViewportSize({ width: 844, height: 390 })
    await button('加速').tap()
    await expect(speed).toHaveText('停止')
    await button('次の武器').tap()
    await expect(weapon).toHaveText('2 主砲')
  })

  test('steering takes over from autopilot and controls hide on pause', async ({ page }) => {
    await page.goto('/?debug=map')
    const auto = page.getByRole('button', { name: '自動操舵' })
    await expect(auto).toHaveAttribute('aria-pressed', 'true')
    for (const name of ['左旋回', '右旋回']) {
      await page.getByRole('button', { name }).tap()
      await expect(auto).toHaveAttribute('aria-pressed', 'false')
      await auto.tap()
      await expect(auto).toHaveAttribute('aria-pressed', 'true')
    }
    await page.getByRole('button', { name: '拡大' }).tap()
    await page.getByRole('button', { name: '縮小' }).tap()
    await page.keyboard.press('Escape')
    await expect(page.locator('#helm')).toBeHidden()
  })
})

test('app starts and canvas is present', async ({ page }) => {
  await page.goto('/')
  const canvas = page.locator('canvas#game-canvas')
  await expect(canvas).toBeVisible()
})

test('canvas has nonzero dimensions', async ({ page }) => {
  await page.goto('/')
  const canvas = page.locator('canvas#game-canvas')
  const box = await canvas.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.width).toBeGreaterThan(0)
  expect(box!.height).toBeGreaterThan(0)
})

test('HUD text is visible', async ({ page }) => {
  await page.goto('/')
  // wait for game to render at least one frame
  await page.waitForTimeout(500)
  // The HUD is drawn on canvas, so we check for the canvas element and that the page loaded
  await expect(page.locator('canvas#game-canvas')).toBeVisible()
  // page title
  await expect(page).toHaveTitle('Battleship Operation')
})
