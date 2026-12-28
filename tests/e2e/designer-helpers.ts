import { expect, type Locator, type Page } from '@playwright/test'

const mapColors = {
  valid: [81, 239, 161, 255],
  vacant: [41, 206, 129, 128],
  clear: [0, 0, 0, 0],
}

export async function expectPlacementColor(tiles: Locator, color: keyof typeof mapColors) {
  await expect(tiles.first()).toBeVisible()
  await expect(tiles.page().locator('canvas.sd-placement-map')).toBeVisible()
  await expect.poll(() => tiles.evaluateAll((cells, expected) => {
    const canvas = document.querySelector<HTMLCanvasElement>('canvas.sd-placement-map')!
    const bounds = canvas.getBoundingClientRect()
    const { width, height } = canvas
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, width, height).data
    for (const cell of cells) {
      const rect = cell.getBoundingClientRect()
      // Sample across larger tiles to detect gaps after UI scaling or zoom.
      const points = Math.min(rect.width, rect.height) >= 12 ? [0.25, 0.5, 0.75] : [0.5]
      for (const point of points) {
        const x = Math.floor((rect.left + rect.width * point - bounds.left) * width / bounds.width)
        const y = Math.floor((rect.top + rect.height * point - bounds.top) * height / bounds.height)
        const offset = (y * width + x) * 4
        const actual = pixels.slice(offset, offset + 4)
        // Translucent colours can round by one channel value during alpha conversion.
        if (!expected.every((value, i) => Math.abs(actual[i]! - value) <= 1)) {
          return { tile: cell.getAttribute('aria-label'), x, y, actual: [...actual], expected }
        }
      }
    }
    return cells.length ? null : 'missing tiles'
  }, mapColors[color])).toBeNull()
}

// Seed before the first navigation. Later visits must load the progress saved by the game.
export async function seedCampaign(page: Page, campaign: Record<string, unknown>) {
  await page.addInitScript(initial => {
    const key = 'battleship-campaign-v1'
    if (localStorage.getItem(key) === null) localStorage.setItem(key, initial)
  }, JSON.stringify(campaign))
}

export async function openTitle(page: Page) {
  await page.addInitScript(() => {
    const draw = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (text === 'スタート') this.canvas.dataset.startReady = 'true'
      return draw.call(this, text, x, y, maxWidth)
    }
  })
  await page.goto('/')
  const canvas = page.locator('canvas#game-canvas')
  await expect(canvas).toBeVisible()
  // The start screen publishes its スタート region on the first rendered frame.
  await expect(canvas).toHaveAttribute('data-start-ready', 'true')
  return canvas
}

export async function openPort(page: Page, shipClass?: 'cruiser' | 'battleship'): Promise<void> {
  if (shipClass) await seedCampaign(page, { shipClass })
  const canvas = await openTitle(page)
  const box = await canvas.boundingBox()
  if (!box) throw new Error('Start canvas has no bounds')
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.67)
  await expect(page.locator('.home-port')).toBeVisible()
}

export async function returnToPort(page: Page) {
  await page.getByRole('button', { name: '母港へ', exact: true }).click()
  await expect(page.locator('.home-port')).toBeVisible()
}

export async function enterDesigner(page: Page) {
  await page.locator('[data-panel="design"]').click()
  await expect(page.locator('.sd-root--design')).toBeVisible()
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  await expect(page.locator('.sd-ship-select')).toHaveCount(0)
}

export async function openDesigner(page: Page, shipClass?: 'cruiser' | 'battleship') {
  await openPort(page, shipClass)
  await enterDesigner(page)
}

export async function openFundedDesigner(page: Page, shipClass = 'destroyer') {
  await seedCampaign(page, { shipClass, credits: 50000 })
  await openDesigner(page)
}

export async function skipOpening(page: Page) {
  const movie = page.locator('dialog[data-campaign-movie="1"]')
  await movie.getByRole('button', { name: 'スキップ' }).click({ timeout: 5000 })
  await expect(movie).toBeHidden()
}

export async function purchaseAndDeploy(page: Page) {
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await page.getByRole('button', { name: '購入して出撃', exact: true }).click()
  await skipOpening(page)
}

export async function openHullPicker(page: Page) {
  await page.getByRole('button', { name: '艦船選択', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '母体艦を選択' })
  await expect(dialog).toBeVisible()
  return dialog
}

export async function selectHull(page: Page, id: string) {
  const dialog = await openHullPicker(page)
  const leaf = page.locator(`button[data-hull-id="${id}"]`)
  await expect(dialog.locator(leaf)).toHaveCount(1)
  for (const branch of await dialog.locator('details').filter({ has: leaf }).all()) {
    if (await branch.getAttribute('open') === null) await branch.locator(':scope > summary').click()
  }
  await dialog.locator(leaf).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByLabel('艦船選択')).toHaveAttribute('value', id)
}

export async function openBattleshipWithGallery(page: Page) {
  await openDesigner(page, 'battleship')
  await selectHull(page, 'hull.battleship.basic')
}

export async function openPartShortcuts(page: Page) {
  await page.getByRole('button', { name: '手動設計', exact: true }).click()
  await page.getByRole('button', { name: '追加', exact: true }).click()
}
