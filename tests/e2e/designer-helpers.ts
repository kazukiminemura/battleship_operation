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

export async function purchaseAndDeploy(page: Page) {
  await page.getByRole('button', { name: '出撃', exact: true }).click()
  await page.getByRole('button', { name: '購入して出撃', exact: true }).click()
}

export async function openBattleshipWithGallery(page: Page) {
  await page.addInitScript(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({
    shipClass: 'battleship', equipment: ['part.funnel.large'],
  })))
  await openDesigner(page)
  await page.getByLabel('艦船選択').selectOption('hull.battleship.basic')
  await expect(page.locator('path[data-battery="auto-aa"]')).toHaveCount(0)
  const manage = page.getByRole('button', { name: '設計図管理', exact: true })
  await manage.click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.evaluate(() => {
    const key = 'battleship-freeform-designer-v1'
    const saved = JSON.parse(localStorage.getItem(key)!)
    for (const part of saved.design.components) {
      if (part.category === 'bridge') part.partId = 'part.bridge.bb'
      if (part.category === 'funnel') part.partId = 'part.funnel.large'
    }
    localStorage.setItem(key, JSON.stringify(saved))
  })
  await manage.click()
  await page.getByRole('button', { name: '読込', exact: true }).click()
}
