import { expect, test } from '@playwright/test'
import { openBattleshipWithGallery } from './designer-helpers'

test.use({ contextOptions: { reducedMotion: 'reduce' } })

test('battleship grid response when selecting, previewing and moving the forward gun', async ({ page }) => {
  test.setTimeout(120000)
  await page.setViewportSize({ width: 1440, height: 960 })
  await openBattleshipWithGallery(page)
  await page.getByRole('button', { name: '手動設計' }).click()
  const measurements = await page.evaluate(async () => {
    const gun = () => document.querySelector<HTMLButtonElement>('button.sd-hlg-component--weapon')!
    const paint = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    const times: Record<string, number[]> = {}
    async function sample(name: string, action: () => void) {
      const start = performance.now()
      action()
      await paint()
      const elapsed = Math.round(performance.now() - start)
      times[name] ??= []
      times[name].push(elapsed)
    }
    const initial = gun().getAttribute('style')
    await paint()
    for (let i = 0; i < 3; i++) {
      await sample('select', () => gun().click())
      const cells = document.querySelectorAll<HTMLButtonElement>('.sd-hlg-cell--movable')
      if (cells.length < 4) throw new Error('missing placement candidates')
      for (const cell of [cells[0]!, cells[1]!, cells[2]!, cells[3]!]) {
        const rect = cell.getBoundingClientRect()
        await sample('hover', () => cell.dispatchEvent(new PointerEvent('pointermove', {
          bubbles: true, pointerType: 'mouse', clientX: rect.x + rect.width / 2, clientY: rect.y + rect.height / 2,
        })))
      }
      await sample('move', () => cells[i % 2 ? 1 : 2]!.click())
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await paint()
    }
    return { times, count: document.querySelectorAll('.sd-hlg-cell').length, moved: initial !== gun().getAttribute('style') }
  })
  console.log(JSON.stringify(measurements))
  expect(measurements.moved).toBe(true)
})
