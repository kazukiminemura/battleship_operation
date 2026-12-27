import { expect, type Page } from '@playwright/test'

export async function openPort(page: Page, shipClass?: 'cruiser' | 'battleship'): Promise<void> {
  if (shipClass) await page.addInitScript(type => {
    localStorage.setItem('battleship-campaign-v1', JSON.stringify({ shipClass: type }))
  }, shipClass)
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
  await page.addInitScript(shipClass => {
    localStorage.setItem('battleship-campaign-v1', JSON.stringify({ shipClass, credits: 50000 }))
  }, shipClass)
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
