import { expect, test } from '@playwright/test'
import { enterDesigner, openDesigner, openPartShortcuts, openPort, returnToPort, selectHull } from './designer-helpers'

test.use({ contextOptions: { reducedMotion: 'reduce' } })

const guns = ['part.weapon.weapon.secondary.100mm.cl', 'part.weapon.weapon.secondary.127mm.twin', 'part.weapon.weapon.secondary.127mm.dual']
const machineGuns = ['part.weapon.weapon.aa.machinegun.25mm.2', 'part.weapon.weapon.aa.machinegun.25mm.3']

test('unlocks AA fitting options with both gun lines and refits the battleship prototype', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 })
  await page.addInitScript(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({
    credits: 2000, shipClass: 'battleship', equipment: ['part.funnel.large'],
  })))
  await openPort(page)
  await page.locator('[data-panel="tech"]').click()
  for (const [family, ids] of [['defense', guns], ['machinegun', machineGuns]] as const) {
    await page.locator(`[data-family="${family}"]`).click()
    for (const id of ids) await page.locator(`[data-develop="${id}"]`).click()
  }
  await expect(page.locator('.sd-campaign-summary strong')).toHaveText('1,590')
  await returnToPort(page)
  await enterDesigner(page)
  await selectHull(page, 'hull.battleship.basic')
  await page.getByRole('button', { name: '手動設計', exact: true }).click()
  for (const [category, name, id] of [
    ['bridge', '艦橋', 'part.bridge.bb.aa'],
    ['funnel', '煙突', 'part.funnel.large.aa'],
  ] as const) {
    const installed = page.locator('button.sd-hlg-component--' + category)
    await installed.click()
    await page.getByRole('combobox', { name: name + 'の換装' }).selectOption(id)
    await expect(installed).toHaveAccessibleName(/対空仕様/)
    await expect(page.locator('.sd-hull-plan-outline path[data-battery]')).toHaveCount(2)
  }
  await expect(page.locator('.sd-btn-deploy')).toBeEnabled()
})

test('keeps AA options locked when only the dual-purpose gun has been developed', async ({ page }) => {
  await page.addInitScript(equipment => localStorage.setItem('battleship-campaign-v1', JSON.stringify({
    shipClass: 'cruiser', equipment,
  })), [...guns, 'part.funnel.large'])
  await openDesigner(page)
  await selectHull(page, 'hull.cruiser.player')
  await openPartShortcuts(page)
  await expect(page.getByRole('button', { name: '大型艦橋を1基追加' })).toBeVisible()
  await expect(page.getByLabel('配置時の仕様')).toHaveCount(0)
  await page.locator('button.sd-hlg-component--bridge').click()
  await expect(page.getByLabel('艦橋の換装').locator('option[value="part.bridge.ca.aa"]')).toHaveCount(0)
})

test('fits both researched AA structures to a heavy cruiser but not a light cruiser', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 1000 })
  await page.addInitScript(equipment => localStorage.setItem('battleship-campaign-v1', JSON.stringify({
    credits: 50000, shipClass: 'cruiser', equipment,
  })), [...guns, ...machineGuns, 'part.funnel.large'])
  await openDesigner(page)
  await selectHull(page, 'hull.cruiser.player')
  await openPartShortcuts(page)
  const variant = page.getByLabel('配置時の仕様')
  await expect(variant).toHaveValue('normal')
  await expect(page.getByRole('button', { name: '大型艦橋を1基追加' })).toBeVisible()
  const smallStack = page.getByRole('button', { name: '小型煙突Iを1基追加', exact: true })
  await expect(smallStack).toHaveCount(0)
  // Replace the stock large funnel and bridge with their AA variants.
  for (const category of ['funnel', 'bridge']) {
    await page.locator('button.sd-hlg-component--' + category).first().click()
    await page.getByRole('button', { name: '削除', exact: true }).click()
  }
  // Clear the low pair of dual-purpose guns where the outboard galleries will sit.
  const pair = page.locator('button.sd-hlg-component[aria-label^="12.7cm 両用砲、砲台高0m"]')
  await expect(pair).toHaveCount(2)
  await pair.first().click()
  await page.locator('.sd-selection-delete').click()
  if (await pair.count()) {
    await pair.click()
    await page.locator('.sd-selection-delete').click()
  }
  await variant.selectOption('aa')
  await page.getByRole('button', { name: '大型艦橋（対空仕様）を1基追加' }).click()
  await page.getByRole('button', { name: '大型煙突I（対空仕様）を1基追加' }).click()
  await page.mouse.move(0, 0)
  await variant.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('heavy-cruiser-aa.png') })
  await expect(page.locator('.sd-hull-plan-outline path[data-battery]')).toHaveCount(2)
  await expect(page.locator('.sd-btn-deploy')).toBeEnabled()
  await selectHull(page, 'hull.cruiser.light')
  await page.getByRole('button', { name: '追加', exact: true }).click()
  await expect(page.getByRole('button', { name: '小型艦橋を1基追加' })).toBeVisible()
  await expect(smallStack).toBeVisible()
  await expect(variant).toHaveCount(0)
  await expect(page.getByRole('button', { name: /（対空仕様）を1基追加/ })).toHaveCount(0)
})
