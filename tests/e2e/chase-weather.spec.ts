import { expect, test, type Page } from '@playwright/test'
import type { WeatherCondition } from '../../src/game/simulation/types'

async function chaseScene(page: Page, weather: 'rain' | 'night') {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  return page.evaluateHandle(async expected => {
    const { CanvasRenderer } = await import('/src/game/rendering/canvas.ts')
    const { createInitialState } = await import('/src/game/data/masterdata.ts')
    const canvas = document.createElement('canvas')
    document.body.replaceChildren(canvas)
    const renderer = new CanvasRenderer(canvas)
    const state = expected === 'rain' ? createInitialState('destroyer', 3) : createInitialState('battleship', 8)
    const ship = state.entities.get('ship.player')
    if (ship?.kind !== 'ship' || state.weather !== expected) throw new Error('Expected sortie weather ' + expected)
    renderer.setChaseCamera(true)
    const sample = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
    return { renderer, state, ship, canvas, sample }
  }, weather)
}

test('chase sky and sea follow the sortie weather across camera changes', async ({ page }) => {
  const sortie = await chaseScene(page, 'rain')
  const frames = await sortie.evaluate(({ renderer, state, ship, sample, canvas }) => {
    const overlay = canvas.getContext('2d')!
    renderer.followPlayer(ship, state.tick)
    renderer.render(state)
    const scene = document.querySelector<HTMLCanvasElement>('#three-battlefield-canvas')!

    // Keep the ship, bearing and tick fixed. Read WebGL before compositing
    // the HUD so that a dark overlay on a daylight scene cannot pass.
    const frame = (weather: WeatherCondition) => {
      renderer.render({ ...state, weather })
      const brightness = (y: number) => {
        sample.drawImage(scene, 160, y, 240, 48, 0, 0, 24, 8)
        const pixels = sample.getImageData(0, 0, 24, 8).data
        let total = 0
        for (let i = 0; i < pixels.length; i += 4) total += pixels[i]! + pixels[i + 1]! + pixels[i + 2]!
        return total / (24 * 8 * 3)
      }
      const sky = overlay.getImageData(160, 150, 240, 60).data
      let drops = 0
      for (let i = 3; i < sky.length; i += 4) if (sky[i]! > 0) drops++
      return { sky: brightness(150), sea: brightness(400), drops }
    }
    const rain = frame(state.weather)
    renderer.setChaseCamera(false)
    renderer.render(state)
    renderer.setChaseCamera(true)
    renderer.followPlayer(ship, state.tick)
    return { rain, restored: frame(state.weather), night: frame('night'), clear: frame('clear') }
  })
  expect(frames.restored).toEqual(frames.rain)
  expect(frames.rain.drops).toBeGreaterThan(10)
  expect(frames.clear.drops).toBe(0)
  expect(frames.night.drops).toBe(0)
  for (const region of ['sky', 'sea'] as const) {
    expect(frames.clear[region]).toBeGreaterThan(frames.rain[region])
    expect(frames.rain[region]).toBeGreaterThan(frames.night[region])
  }
})

test('night sortie projects two sweeping beams from the bridge', async ({ page }) => {
  const sortie = await chaseScene(page, 'night')
  const result = await sortie.evaluate(({ renderer, state, ship, sample: ctx, canvas }) => {
    const draw = (tick: number) => {
      renderer.followPlayer(ship, tick)
      renderer.render({ ...state, tick })
      const scene = document.querySelector<HTMLCanvasElement>('#three-battlefield-canvas')!
      ctx.drawImage(scene, 0, 0, 300, 150)
    }
    const frame = (tick: number) => {
      draw(tick)
      const pixels = ctx.getImageData(0, 0, 300, 150).data
      // Track bright, warm reflections outside the central hull silhouette.
      const count = [0, 0]
      let spread = 0
      for (let i = 300 * 60 * 4; i < pixels.length; i += 4) {
        const dx = (i / 4) % 300 - 150
        if (Math.abs(dx) < 20 || pixels[i]! < 85) continue
        count[dx < 0 ? 0 : 1]!++
        spread += Math.abs(dx)
      }
      return { count, spread: spread / (count[0]! + count[1]!) }
    }
    const wide = frame(85)
    const narrow = frame(255)
    // Include the overlay in case a full-screen tint is applied a second time.
    const seaBrightness = (chase: boolean) => {
      renderer.setChaseCamera(chase)
      renderer.setZoom(chase ? 1 : 2)
      draw(30)
      ctx.drawImage(canvas, 0, 0, 300, 150)
      const sea = ctx.getImageData(22, 92, 60, 24).data
      let sum = 0
      for (let i = 0; i < sea.length; i += 4) {
        sum += .2126 * sea[i]! + .7152 * sea[i + 1]! + .0722 * sea[i + 2]!
      }
      return sum / (sea.length / 4)
    }
    return { wide, narrow, tactical: seaBrightness(false), chase: seaBrightness(true) }
  })
  for (const frame of [result.wide, result.narrow]) {
    expect(Math.min(...frame.count)).toBeGreaterThan(10)
  }
  expect(result.wide.spread).toBeGreaterThan(result.narrow.spread + 10)
  expect(result.chase).toBeGreaterThan(10)
  expect(Math.abs(result.tactical - result.chase)).toBeLessThan(7)
})
