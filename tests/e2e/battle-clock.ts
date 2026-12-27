import { expect, type Page } from '@playwright/test'

// Accelerate long approaches while keeping the simulation's fixed tick size.
export async function accelerateBattle(page: Page, secondsPerFrame: number | 'toggle') {
  const delta = secondsPerFrame === 'toggle' ? '(window.fast ? 2 : delta)' : `(window.fast === false ? delta : ${secondsPerFrame})`
  await page.route('**/src/game/simulation/ticker.ts*', async route => {
    const response = await route.fetch()
    const source = await response.text()
    const step = 'this.accumulator += delta'
    expect(source).toContain(step)
    await route.fulfill({ response, body: source.replace(step, 'this.accumulator += ' + delta) })
  })
}
