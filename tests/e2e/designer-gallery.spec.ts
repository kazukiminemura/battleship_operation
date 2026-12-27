import { expect, test, type Locator } from '@playwright/test'
import { openBattleshipWithGallery } from './designer-helpers'

async function expectContained(outer: Locator, inner: Locator) {
  const box = (await outer.boundingBox())!
  // Measure projected geometry without the SVG stroke. The drawing rounds vertices to 0.25 units.
  const aa = await inner.evaluate(path => path.getBoundingClientRect().toJSON())
  expect(aa.left).toBeGreaterThanOrEqual(box.x - .25)
  expect(aa.top).toBeGreaterThanOrEqual(box.y - .25)
  expect(aa.right).toBeLessThanOrEqual(box.x + box.width + .25)
  expect(aa.bottom).toBeLessThanOrEqual(box.y + box.height + .25)
}

test('selects both prototype structures from their outboard AA and encloses the guns in both views', async ({ page }, info) => {
  await openBattleshipWithGallery(page)
  await page.getByRole('button', { name: '手動設計', exact: true }).click()
  const batteries = page.locator('.sd-hull-plan-outline path[data-battery]')
  await expect(batteries).toHaveCount(2)
  const names = new Set()
  for (const battery of await batteries.all()) {
    const aa = (await battery.boundingBox())!
    await page.mouse.click(aa.x + aa.width / 2, aa.y + aa.height * .15)
    const button = page.locator('.sd-hlg-component--selected')
    await expect(button).toHaveCount(1)
    names.add(await button.getAttribute('aria-label'))
    await page.screenshot({ path: info.outputPath(`gallery-${names.size}.png`) })
    await expectContained(button, battery)
    const side = page.locator('.sd-blueprint-part[data-selected="true"]')
    await expectContained(side.locator('.sd-blueprint-hitbox'), side.locator('path[data-battery]'))
  }
  expect(names.size).toBe(2)
  const aa = (await batteries.first().boundingBox())!
  await page.mouse.move(aa.x + aa.width / 2, aa.y + aa.height * .85)
  await page.mouse.down()
  await page.mouse.move(aa.x + aa.width / 2, aa.y + aa.height / 2, { steps: 3 })
  const ghost = page.locator('.sd-move-ghost')
  await expect(ghost).toBeVisible()
  expect((await ghost.boundingBox())!.height).toBeGreaterThan(aa.height * .9)
  await page.mouse.up()
})
