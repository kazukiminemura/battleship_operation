import { expect, test } from '@playwright/test'
import { openDesigner } from './designer-helpers'

test('keeps the effects gallery out of the designer and plays weapons by direct URL', async ({ page }, info) => {
  await openDesigner(page)
  await expect(page.locator('.sd-loadout-slots-title', { hasText: '兵装スロット' })).toBeVisible()
  await expect(page.locator('a[href$="effects.html"]')).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('weapon-slots.png') })
  const gallery = await page.context().newPage()
  await gallery.goto('/effects.html')
  await expect(gallery.getByRole('heading')).toHaveText('攻撃エフェクト一覧')
  const rows = gallery.locator('.row')
  await expect(rows.first()).toBeVisible()
  const count = await rows.count()
  expect(count).toBeGreaterThan(400)
  await gallery.getByLabel('兵装の種類').selectOption({ label: '機雷' })
  await expect(rows).toHaveCount(4)
  await gallery.getByRole('searchbox').fill('weapon.torpedo.mine.timer')
  await expect(rows).toHaveCount(1)
  await rows.click()
  await expect(rows).toHaveAttribute('aria-pressed', 'true')
  const frame = () => rows.locator('canvas').first().evaluate(c => (c as HTMLCanvasElement).toDataURL())
  const start = await frame()
  await expect.poll(frame).not.toBe(start)
  await rows.press('Enter')
  await expect(rows).toHaveAttribute('aria-pressed', 'false')
  await gallery.getByText('クリア').click()
  await expect(rows).toHaveCount(count)
  await gallery.setViewportSize({ width: 390, height: 844 })
  await gallery.getByLabel('飛翔エフェクト').selectOption({ label: '赤色光線' })
  await expect(rows.first()).toBeVisible()
  await expect(rows.first().locator('canvas')).toHaveCount(5)
  await expect(rows.first().getByLabel('地上爆発')).toBeVisible()
  expect(await gallery.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await gallery.close()
  await expect(page.locator('.sd-root--design')).toBeVisible()
})

test('renders every weapon and phase using the battlefield canvas effects', async ({ page }) => {
  await page.goto('/effects.html')
  await expect(page.locator('.row').first()).toBeVisible()
  const empty = await page.evaluate(async () => {
    const { attackCatalog } = await import('/src/game/data/attack-catalog.ts')
    const { paintAttack, phases } = await import('/src/harness/attack-preview.ts')
    const canvas = document.createElement('canvas')
    canvas.width = 220
    canvas.height = 106
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    const missing: string[] = []
    for (const attack of attackCatalog) {
      for (const phase of phases) {
        paintAttack(ctx, attack, phase)
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data
        if (!new Uint32Array(pixels.buffer).some(Boolean)) missing.push(attack.id + ' ' + phase)
      }
    }
    return missing
  })
  expect(empty).toEqual([])
})

test('shows a dedicated wave charge, continuous beam and animated impacts', async ({ page }) => {
  await page.goto('/effects.html')
  await page.getByLabel('飛翔エフェクト').selectOption({ label: '波動チャージ・照射' })
  const row = page.locator('.row')
  await expect(row).toHaveCount(1)
  await expect(row).toHaveAttribute('title', 'weapon.gun.wave')
  const frames = () => row.locator('canvas').evaluateAll(nodes =>
    nodes.map(node => (node as HTMLCanvasElement).toDataURL()))
  await expect.poll(() => row.getByLabel('飛翔・敷設').evaluate(node => {
    const canvas = node as HTMLCanvasElement
    return canvas.width && canvas.getContext('2d')!.getImageData(canvas.width - 3, canvas.height / 2, 1, 1).data[3]
  })).toBeGreaterThan(200)
  const still = await frames()
  await row.click()
  await expect.poll(async () => (await frames()).map((frame, i) => frame !== still[i])).toEqual([true, true, true, true, true])
})

test('loads Blender artwork and animates all five phases of a salvo', async ({ page }) => {
  await page.goto('/effects.html')
  const row = page.locator('.row').first()
  await expect(row).toBeVisible()
  const assets = await page.evaluate(() => performance.getEntriesByType('resource').map(r => new URL(r.name).pathname))
  for (const name of ['muzzle', 'flight', 'impact', 'target', 'water', 'ground']) {
    expect(assets.some(path => path.endsWith('/' + name + '.png'))).toBe(true)
  }
  const frames = () => row.locator('canvas').evaluateAll(nodes =>
    nodes.map(node => (node as HTMLCanvasElement).toDataURL()))
  const still = await frames()
  await row.click()
  await expect.poll(async () => (await frames()).map((frame, i) => frame !== still[i])).toEqual([true, true, true, true, true])
})

test('replays the sinking and switches back to an individual salvo', async ({ page }) => {
  await page.goto('/effects.html')
  const preview = page.getByRole('button', { name: /着水と撃沈/ })
  await expect(preview).toBeVisible()
  const sample = () => preview.locator('canvas').evaluate(c => (c as HTMLCanvasElement).toDataURL())
  const still = await sample()
  await preview.click()
  await expect(preview).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(sample).not.toBe(still)
  await page.locator('.row').first().click()
  await expect(preview).toHaveAttribute('aria-pressed', 'false')
  await expect.poll(sample).toBe(still)
})

test('all 39 research weapons have distinct launch, flight and hit frames', async ({ page }) => {
  await page.goto('/effects.html')
  const counts = await page.evaluate(async () => {
    const { weaponFamilies } = await import('/src/game/data/weapon-branches.ts')
    const { attackCatalog } = await import('/src/game/data/attack-catalog.ts')
    const { paintAttack, phases, targetReady } = await import('/src/harness/attack-preview.ts')
    const { blastReady } = await import('/src/game/rendering/blast-art.ts')
    await Promise.all([targetReady, blastReady])
    const canvas = document.createElement('canvas')
    canvas.width = 220
    canvas.height = 106
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    const weapons = weaponFamilies.special.groups.flatMap(group => group.columns.flatMap(column =>
      column.ids.map(part => attackCatalog.find(a => 'part.weapon.' + a.id === part)!)))
    return phases.slice(0, 3).map(phase => new Set(weapons.map(weapon => {
      paintAttack(ctx, weapon, phase)
      return canvas.toDataURL()
    })).size)
  })
  expect(counts).toEqual([39, 39, 39])
})
