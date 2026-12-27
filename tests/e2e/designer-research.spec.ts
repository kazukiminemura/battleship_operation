import { test, expect, type Page } from '@playwright/test'
import { equipmentSeries } from '../../src/game/data/equipment-series'
import { openPort, returnToPort, enterDesigner, purchaseAndDeploy } from './designer-helpers'

const bridgeButton = (page: Page, id: string) => page.locator(`[data-develop="part.bridge.${id}"]`)
const auxButton = (page: Page, id: string) => page.locator(`[data-develop="part.aux.${id}"]`)

test('research compares cards to the current loadout and follows slot changes', async ({ page }, info) => {
  await openPort(page)
  await page.locator('[data-panel="tech"]').click()
  const select = page.getByLabel('比較する装備')
  await expect(select).toHaveValue('0')
  const card = page.locator('[data-reward="artillery-4.1"]')
  const stat = (label: string) => card.locator('.sd-national-stats span').filter({ hasText: label })
  await expect(stat('射程')).toContainText('(+270)')
  await expect(stat('射程').locator('b')).toHaveCSS('color', 'rgb(128, 247, 168)')
  await expect(stat('重量').locator('b')).toHaveCSS('color', 'rgb(255, 153, 153)')
  await card.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('research-deltas.png') })
  await select.selectOption('1')
  await expect(stat('射程')).toContainText('(+7183)')
  await expect(stat('散布界').locator('.sd-refit-delta')).toHaveCount(0)
  await page.locator('[data-family="aux"]').click()
  const radar = page.locator('[data-model="part.aux.radar.mk2"]')
  await expect(radar.locator('.sd-reference')).toContainText('電波探信儀I')
  await expect(radar.locator('.sd-rating .sd-refit-delta').first()).toBeVisible()
})

test('research branches open from guns and bridges and retain individual rewards on reload', async ({ page }) => {
  await page.goto('/')
  // Leave enough credits to distinguish a locked model from an unaffordable one after reload.
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({ credits: 490 })))
  const open = async () => {
    await openPort(page)
    await page.locator('[data-panel="tech"]').click()
    await expect(page.locator('.dock-transition')).toHaveCount(0)
  }
  await open()
  const project = (id: number) => page.locator(`[data-project="artillery-${id}"]`)
  const boxes = await Promise.all([1, 2, 3, 4, 5].map(id => project(id).boundingBox()))
  for (const [from, to] of [[0, 1], [1, 2], [2, 4]] as const) {
    expect(boxes[from]!.x + boxes[from]!.width).toBeLessThan(boxes[to]!.x)
  }
  expect(boxes[0]!.x + boxes[0]!.width).toBeLessThan(boxes[3]!.x)
  const reward = (id: string) => page.locator(`[data-reward="artillery-${id}"]`)
  const buy = (id: string) => page.locator(`[data-develop="artillery-${id}@${id.startsWith('4.') ? 'length' : 'bore'}"]`)
  const dim = 'rgb(5, 15, 23)'
  await expect(reward('4.1')).not.toHaveCSS('background-color', dim)
  await expect(reward('1.1')).not.toHaveCSS('background-color', dim)
  await expect(reward('4.1')).toContainText('12.7cm 35口径砲')
  // 127/35 uses the 127/40 reference of 14,800 m, scaled by 1 - 5/120.
  await expect(reward('4.1')).toContainText('射程14183')
  await expect(page.getByRole('combobox', { name: /直径を固定|砲身長を固定/ })).toHaveCount(0)
  await expect(reward('3.2')).toContainText('46cm 30口径砲')
  await expect(reward('4.7')).toContainText('12.7cm 65口径砲')
  const barrels = page.getByLabel('散布界を比較する連装数')
  const spread = (id: string) => reward(id).locator('.sd-national-stats span').filter({ hasText: '散布界' })
  const width = async (id: string) => parseFloat((await spread(id).innerText()).split('m')[0]!.replace(/[^0-9.]/g, ''))
  await barrels.selectOption('1')
  const single = await width('4.1')
  expect(await width('4.7')).toBeLessThan(single)
  await barrels.selectOption('3')
  expect(await width('4.1')).toBeGreaterThan(single)
  await reward('4.1').press('Enter')
  await expect(page.locator('.sd-lab-info li').first()).toContainText('35口径')
  await expect(page.locator('.sd-lab-info li').first()).toContainText('爆風半径')
  await expect(reward('1.1')).toHaveAttribute('data-state', 'done')
  await expect(buy('1.1')).toContainText('開発済')
  await expect(buy('1.1')).toBeDisabled()
  await expect(buy('1.2')).toBeEnabled()
  await expect(buy('4.1')).toBeEnabled()
  await reward('1.1').press('Enter')
  await expect(page.locator('.sd-campaign-summary strong')).toHaveText('490')
  await page.getByRole('button', { name: /副砲・防空へ/ }).click()
  const comparison = page.getByRole('region', { name: '副砲・防空の性能比較' })
  const firstDefense = comparison.locator('[data-develop="part.weapon.weapon.secondary.100mm.cl"]')
  const next = comparison.locator('[data-develop="part.weapon.weapon.secondary.127mm.twin"]')
  await expect(comparison.locator('h4')).toHaveCount(4)
  await expect(comparison.locator('.sd-national-row').first()).toContainText('攻撃力')
  await expect(firstDefense).toHaveAccessibleName(/^Ⅰ /)
  await expect(next).toHaveAccessibleName(/^Ⅱ /)
  await expect(next).toBeDisabled()
  const secondCard = comparison.locator('.sd-national-row:has([data-develop="part.weapon.weapon.secondary.127mm.twin"])')
  await expect(secondCard).toHaveCSS('background-color', dim)
  await firstDefense.click()
  await expect(secondCard).not.toHaveCSS('background-color', dim)
  await expect(comparison.locator('.sd-national-row').first()).not.toHaveCSS('background-color', dim)
  await expect(next).toBeEnabled()
  await page.getByRole('button', { name: /機関砲・防空/ }).click()
  await expect(comparison.locator('.sd-model-mark').last()).toHaveText('Ⅶ')
  await page.getByRole('button', { name: /特殊投射・囮/ }).click()
  await expect(comparison.locator('h4').last()).toHaveText('囮発射機')
  await page.locator('button[data-family="artillery"]').click()
  await buy('1.2').click()
  await expect(project(2)).toHaveAttribute('data-locked', 'false')
  await expect(reward('1.3')).toHaveAttribute('data-state', 'ready')
  await expect(page.locator('button[data-family="torpedo"]')).not.toContainText('未解放')
  await page.locator('button[data-family="torpedo"]').click()
  const torpedoes = page.getByRole('region', { name: '魚雷の性能比較' })
  await expect(torpedoes.locator('h4')).toHaveText(['通常魚雷', '酸素魚雷', '誘導魚雷'])
  await expect(torpedoes.locator('.sd-model-mark').last()).toHaveText('Ⅹ')
  const oxygen = torpedoes.getByRole('button', { name: /^Ⅰ 32.4cm 酸素魚雷/ })
  await expect(oxygen).toBeDisabled()
  await torpedoes.getByRole('button', { name: /^Ⅰ 56cm 魚雷/ }).click()
  await expect(oxygen).toBeEnabled()
  await expect(torpedoes.getByRole('button', { name: /^Ⅰ 32.4cm 誘導魚雷/ })).toBeEnabled()
  await page.getByRole('button', { name: /特殊・機雷/ }).click()
  await expect(torpedoes.locator('h4')).toHaveText(['特殊魚雷', '機雷'])
  await page.setViewportSize({ width: 375, height: 812 })
  await page.locator('[data-family="aux"]').click()
  for (const id of ['acoustic', 'radar']) {
    await expect(auxButton(page, id)).toContainText('開発済')
    await expect(auxButton(page, id)).toBeDisabled()
  }
  await expect(auxButton(page, 'sonar')).toBeDisabled()
  await expect(auxButton(page, 'radio-sight.mk1')).toBeDisabled()
  await page.locator('button[data-family="systems"]').click()
  await page.locator('[data-reward="systems-1.2"]').click()
  const first = bridgeButton(page, 'dd.front.jp')
  await expect(first.locator('..').locator('.sd-bridge-shape svg')).toHaveCount(2)
  await expect(first.locator('..')).toContainText('幅5 × 長さ7')
  await expect(bridgeButton(page, 'dd.front.jp.mkgamma').locator('..')).toContainText('幅7 × 長さ9')
  const second = bridgeButton(page, 'dd.front.jp.mk2')
  await expect(second).toBeDisabled()
  await first.click()
  await expect(first).toBeDisabled()
  await expect(bridgeButton(page, 'dd.front.us.mk2')).toBeDisabled()
  await second.click()
  await page.locator('[data-family="aux"]').click()
  await expect(auxButton(page, 'sonar')).toBeDisabled()
  await expect(auxButton(page, 'radio-sight.mk2')).toBeDisabled()
  await auxButton(page, 'radio-sight.mk1').click()
  await expect(page.locator('.sd-campaign-summary strong')).toHaveText('100')
  await open()
  await expect(reward('1.1')).toHaveAttribute('data-state', 'done')
  await expect(reward('1.3')).toHaveAttribute('data-state', 'short')
  await expect(reward('1.3')).toHaveCSS('background-color', dim)
  await page.locator('button[data-family="systems"]').click()
  await expect(first).toBeDisabled()
  await expect(second).toBeDisabled()
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('battleship-campaign-v1')!).equipment)
  expect(saved).toEqual(expect.arrayContaining(['part.weapon.weapon.torpedo.560mm.standard', 'part.weapon.weapon.secondary.100mm.cl', 'part.bridge.dd.front.jp', 'part.bridge.dd.front.jp.mk2', 'part.aux.radio-sight.mk1']))
  await page.locator('[data-family="aux"]').click()
  await expect(auxButton(page, 'radio-sight.mk1')).toBeDisabled()
  await expect(auxButton(page, 'radio-sight.mk2')).toBeEnabled()
  await expect(auxButton(page, 'radio-sight.mk3')).toBeDisabled()
  await expect(auxButton(page, 'sonar')).toBeDisabled()
  await expect(auxButton(page, 'sonar.mk2')).toBeDisabled()
})

test('rear bridge and auxiliary marks unlock in order and allow refitting before sortie', async ({ page }) => {
  test.setTimeout(60000)
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({ credits: 2590 })))
  await openPort(page)
  await page.locator('[data-panel="tech"]').click()
  await page.locator('button[data-family="systems"]').click()
  await expect(page.locator('.dock-transition')).toHaveCount(0)
  const ship = page.getByLabel('艦橋の艦種')
  await expect(ship).toHaveValue('destroyer')
  const countries = ['jp', 'us', 'uk', 'de']
  const row = (suffix: string) => Promise.all(countries.map(country =>
    bridgeButton(page, 'dd.front.' + country + suffix).boundingBox()))
  for (const [suffix, label] of [['', 'I'], ['.mk2', 'II'], ['.mk5', 'V'], ['.mkalpha', 'α']] as const) {
    const button = bridgeButton(page, 'dd.front.jp' + suffix)
    await expect(button).toHaveAccessibleName(new RegExp('前艦橋' + label + '（日）'))
    await expect(button.locator('..').locator('strong')).toHaveText('前艦橋' + label)
  }
  const first = await row('')
  const second = await row('.mk2')
  for (const [i, box] of first.entries()) {
    expect(box!.width).toBeGreaterThan(0)
    expect(box!.y).toBeCloseTo(first[0]!.y)
    if (i > 0) expect(box!.x).toBeGreaterThanOrEqual(first[i - 1]!.x + first[i - 1]!.width)
    expect(second[i]!.x).toBeCloseTo(box!.x)
    expect(second[i]!.y).toBeGreaterThanOrEqual(box!.y + box!.height)
  }
  await ship.selectOption('cruiser')
  await expect(bridgeButton(page, 'ca.front.uk')).toBeVisible()
  await expect(bridgeButton(page, 'dd.front.jp')).toBeHidden()
  await ship.selectOption('battleship')
  await expect(bridgeButton(page, 'bb.front.de')).toBeVisible()
  await ship.selectOption('destroyer')
  const rear = page.locator('[data-reward="systems-1.3"]')
  await expect(bridgeButton(page, 'dd.rear.jp')).toBeHidden()
  await rear.click()
  await expect(bridgeButton(page, 'dd.front.jp')).toBeHidden()
  await expect(bridgeButton(page, 'dd.rear.jp')).toBeDisabled()
  await page.locator('[data-reward="systems-1.2"]').click()
  await bridgeButton(page, 'dd.front.jp').click()
  await rear.click()
  for (const country of countries.slice(1)) {
    await expect(bridgeButton(page, 'dd.rear.' + country)).toBeDisabled()
  }
  await expect(bridgeButton(page, 'dd.rear.jp.mk2')).toBeDisabled()
  await expect(bridgeButton(page, 'dd.rear.jp.mkalpha')).toBeDisabled()
  await expect(bridgeButton(page, 'dd.rear.jp')).toContainText('70')
  await bridgeButton(page, 'dd.rear.jp').click()
  await expect(bridgeButton(page, 'dd.rear.jp.mk2')).toContainText('90')
  await bridgeButton(page, 'dd.rear.jp.mk2').click()
  await page.locator('[data-family="aux"]').click()
  await expect(bridgeButton(page, 'dd.rear.jp')).toBeHidden()
  const [sonar1, sight1, sonar2, sight2] = await Promise.all(
    ['sonar', 'radio-sight.mk1', 'sonar.mk2', 'radio-sight.mk2'].map(id => auxButton(page, id).boundingBox()))
  expect(sonar1!.y).toBeCloseTo(sight1!.y)
  expect(Math.abs(sonar1!.x - sight1!.x)).toBeGreaterThanOrEqual(Math.min(sonar1!.width, sight1!.width))
  for (const [base, next] of [[sonar1, sonar2], [sight1, sight2]] as const) {
    expect(next!.x).toBeCloseTo(base!.x)
    expect(next!.y).toBeGreaterThanOrEqual(base!.y + base!.height)
  }
  await expect(auxButton(page, 'sonar.mk2')).toBeDisabled()
  // Neither a front bridge nor just one mark V unlocks the combined sensor.
  for (const sensor of ['acoustic', 'radar']) {
    for (const mark of [2, 3, 4, 5]) {
      await expect(auxButton(page, 'sonar')).toBeDisabled()
      await auxButton(page, sensor + '.mk' + mark).click()
    }
  }
  await expect(auxButton(page, 'sonar')).toBeEnabled()
  await auxButton(page, 'sonar').click()
  await expect(auxButton(page, 'sonar')).toBeDisabled()
  await expect(auxButton(page, 'radio-sight.mk2')).toBeDisabled()
  await expect(auxButton(page, 'sonar.mk2')).toContainText('100')
  await auxButton(page, 'sonar.mk2').click()
  await expect(page.locator('.sd-campaign-summary strong')).toHaveText('1,000')
  await openPort(page)
  await enterDesigner(page)
  await page.getByRole('button', { name: '手動設計' }).click()
  const search = page.getByRole('searchbox')
  await search.fill('後艦橋')
  await expect(page.locator('button.sd-hlg-part')).toHaveCount(2)
  await search.fill('新型探信儀')
  const sonar = page.locator('[data-equip-aux="part.aux.sonar"]')
  const upgrade = page.locator('[data-equip-aux="part.aux.sonar.mk2"]')
  const sensors = page.getByRole('list', { name: '補助兵装一覧' })
  const refit = page.locator('dialog.sd-refit')
  await expect(sonar).toBeDisabled()
  await expect(upgrade).toContainText('併用不可')
  await sensors.getByRole('button', { name: /音波探信儀/ }).click()
  await expect(refit.getByRole('button', { name: /新型探信儀/ }).first()).toBeDisabled()
  await refit.getByRole('button', { name: '1基外す' }).click()
  await expect(sonar).toBeDisabled()
  await sensors.getByRole('button', { name: /電波探信儀/ }).click()
  await refit.getByRole('button', { name: '1基外す' }).click()
  await sonar.click()
  await expect(sonar).toBeDisabled()
  await expect(upgrade).toContainText('換装')
  await upgrade.click()
  await expect(upgrade).toBeDisabled()
  await expect(sonar).toBeEnabled()
  await page.getByRole('list', { name: '補助兵装一覧' }).getByRole('button', { name: /新型探信儀/ }).click()
  await page.locator('dialog.sd-refit').getByRole('button', { name: /新型探信儀/ }).click()
  await expect(sonar).toBeDisabled()
  await expect(upgrade).toBeEnabled()
  await sensors.getByRole('button', { name: / 空$/ }).first().click()
  for (const name of [/^音波探信儀/, /^電波探信儀/]) {
    await expect(refit.getByRole('button', { name }).first()).toBeDisabled()
  }
  await refit.getByRole('button', { name: '閉じる' }).click()
  await page.locator('#sd-tab-stats').click()
  const totals = page.getByRole('region', { name: '艦船設備の合計' })
  await expect(totals.locator('summary')).toHaveCount(16)
  await expect(totals.locator('[data-system="dispersionArea"] summary')).toContainText('散布界縮小率0% / 66%')
  const sonarStats = totals.locator('[data-system="sonar"]')
  await expect(sonarStats.locator('summary')).toContainText('水中索敵60 / 100')
  await expect(totals.locator('[data-system="radar"] summary')).toContainText('レーダー性能60 / 100')
  await sonarStats.locator('summary').click()
  await expect(sonarStats.locator('p')).toContainText('敵魚雷を1,800m以内で警告')
  await purchaseAndDeploy(page)
  await expect(page.locator('.sd-root')).toHaveCount(0)
})

test('advanced auxiliary branches unlock only after the last parent model', async ({ page }) => {
  test.setTimeout(60000)
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({ credits: 12000 })))
  await openPort(page)
  await page.locator('[data-panel="tech"]').click()
  await page.locator('button[data-family="systems"]').click()
  await bridgeButton(page, 'dd.front.jp').click()
  await page.locator('[data-family="aux"]').click()
  const group = (name: string) => page.getByRole('group', { name: '補助兵装の分類' })
    .getByRole('button', { name: new RegExp('^' + name) })
  for (const mark of [2, 3, 4, 5]) await auxButton(page, 'acoustic.mk' + mark).click()
  for (const [parent, branches] of [
    ['radar', [['火力強化', 'aegis-basic']]],
    ['radio-sight', [['索敵・照準', 'fire-director'], ['特殊効果', 'perfect-aim']]],
    ['fire-delay', [['給弾・装填', 'burst-control'], ['給弾・装填', 'explosive']]],
    ['sonar', [['特殊効果', 'fantasy-radar']]],
  ] as const) {
    const series = equipmentSeries('part.aux.' + parent)
    for (const { id } of series.slice(parent === 'radar' ? 1 : 0, -1)) {
      await page.locator(`[data-develop="${id}"]`).click()
    }
    for (const complete of [false, true]) {
      if (complete) await page.locator(`[data-develop="${series.at(-1)!.id}"]`).click()
      for (const [section, child] of branches) {
        await group(section).click()
        await expect(auxButton(page, child)).toBeEnabled({ enabled: complete })
      }
      await group('探知・射撃').click()
    }
  }
})

test('research icons keep labels and costs readable on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await openPort(page)
  await page.locator('[data-panel="tech"]').click()
  const dialog = page.getByRole('dialog', { name: '技術開発' })
  await expect(dialog.locator('.sd-tech-mode button')).toHaveText(['設計部品', '艦種開発', '基礎研究', '改装・僚艦', 'レア装備'])
  const info = dialog.locator('.sd-project-info')
  const ownParts = info.locator(':scope > ul > li')
  await expect(info.locator('strong')).toContainText('自艦用 ' + await ownParts.count() + '種')
  await expect(info.locator('details[open]')).toHaveCount(0)
  await expect(dialog.locator('[data-develop]')).toHaveCount(20)
  await expect(dialog.locator('[data-develop]:enabled')).toHaveCount(0)
  const families = dialog.locator('.sd-project-types button')
  await expect(families).toHaveCount(9)
  await expect(families.locator('b')).toHaveText([
    '主砲', '副砲・防空', '機銃', '魚雷', '対潜', 'ミサイル', '特殊兵装', '艦船設備', '補助兵装',
  ])
  for (const family of await families.all()) {
    await family.click()
    if (await family.getAttribute('data-family') === 'asw') {
      const grid = dialog.getByRole('region', { name: '対潜の性能比較' })
      await expect(grid.locator('h4')).toHaveText(['爆雷', '噴進爆雷', '対潜魚雷'])
      await expect(grid.locator('[data-owned=true]')).toHaveCount(1)
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      continue
    }
    if (await family.getAttribute('data-family') === 'special') {
      const grid = dialog.getByRole('region', { name: '特殊兵装の性能比較' })
      await expect(grid.locator('[data-develop]')).toHaveCount(14)
      await expect(grid.locator('[data-develop]:enabled')).toHaveCount(0)
      await expect(grid.locator('.sd-national-row').first()).toContainText('先に主砲の38.1〜41cm砲')
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      continue
    }
    if (await family.getAttribute('data-family') === 'missile') {
      const grid = dialog.getByRole('region', { name: 'ミサイルの性能比較' })
      await expect(grid.locator('[data-develop]')).toHaveCount(14)
      await expect(grid.locator('[data-develop]:enabled')).toHaveCount(0)
      await expect(grid.locator('.sd-national-row').first()).toContainText('先に主砲の20.3〜25.4cm砲')
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      continue
    }
    if (await family.getAttribute('data-family') === 'torpedo') {
      const grid = dialog.getByRole('region', { name: '魚雷の性能比較' })
      await expect(grid.locator('[data-develop]')).toHaveCount(28)
      await expect(grid.locator('[data-develop]:enabled')).toHaveCount(0)
      await expect(grid.locator('.sd-national-row').first()).toContainText('先に主砲の14cm砲')
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      continue
    }
    if (await family.getAttribute('data-family') === 'machinegun') {
      const grid = dialog.getByRole('region', { name: '機銃の性能比較' })
      await expect(grid.locator('[data-develop]')).toHaveCount(9)
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      continue
    }
    if (await family.getAttribute('data-family') === 'defense') {
      const grid = dialog.getByRole('region', { name: '副砲・防空の性能比較' })
      await expect(grid.locator('h4')).toHaveCount(4)
      await expect(grid.locator('[data-develop]')).toHaveCount(22)
      await expect(grid.locator('[data-develop]:enabled')).toHaveCount(0)
      await expect(grid.locator('.sd-national-row').first()).toContainText('必要')
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      continue
    }
    if (await family.getAttribute('data-family') === 'systems') {
      const tabs = dialog.getByRole('group', { name: '艦船設備の種類' })
      await expect(tabs.getByRole('button')).toHaveText(['前艦橋', '後艦橋', '煙突', '機関'])
      await expect(dialog.locator('.sd-system-guide')).toContainText('指揮能力100で僚艦')
      await expect(dialog.getByLabel('艦橋の艦種')).toHaveValue('destroyer')
      await expect(dialog.locator('[data-reward="systems-1.2"]')).toContainText('前艦橋')
      await expect(dialog.locator('[data-reward="systems-1.3"]')).toContainText('後艦橋')
      await expect(bridgeButton(page, 'dd.front.jp')).toContainText('50')
      await expect(bridgeButton(page, 'dd.front.jp.mk2')).toBeDisabled()
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      await tabs.getByRole('button', { name: '機関', exact: true }).click()
      const grid = dialog.getByRole('region', { name: '機関の性能比較' })
      await expect(grid.locator('[data-develop]')).toHaveCount(24)
      await expect(grid.locator('[data-develop="part.boiler.light"]')).toContainText('開発済')
      await expect(grid.locator('[data-develop="part.turbine.light"]')).toContainText('開発済')
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      continue
    }
    if (await family.getAttribute('data-family') === 'aux') {
      await expect(dialog.getByRole('group', { name: '艦船設備の種類' })).toHaveCount(0)
      await expect(dialog.locator('.sd-system-guide')).toContainText('散布界縮小率は最も高い装置だけが有効')
      const headings = dialog.getByRole('region', { name: '補助兵装の性能比較' }).getByRole('heading')
      await expect(headings.nth(0)).toContainText(/音波探信儀.*水中索敵100で/)
      await expect(headings.nth(1)).toContainText(/電波探信儀.*レーダー性能100で/)
      await expect(headings.nth(2)).toContainText(/電波照準儀.*射撃精度100で.*新型火器管制装置/)
      await expect(headings.nth(3)).toContainText(/新型探信儀.*水中索敵100で.*超越照準レーダー/)
      await expect(headings.nth(3)).toContainText('レーダー性能100で')
      await expect(headings.nth(4)).toContainText(/発砲遅延装置.*散布界面積を66%縮小.*バースト射撃装置/)
      const delays = dialog.locator('.sd-national-row').filter({ hasText: '発砲遅延装置' })
      await expect(delays.first()).toContainText('散布界縮小率10%')
      await expect(delays.last()).toContainText('散布界縮小率66%')
      const sonarLevels = dialog.locator('.sd-national-row').filter({ hasText: '新型探信儀' })
      await expect(sonarLevels.first()).toContainText('水中索敵+60')
      await expect(sonarLevels.first()).toContainText('レーダー性能+60')
      await expect(sonarLevels.last()).toContainText('レーダー性能+100')
      await expect(sonarLevels.last()).toContainText('水中索敵+100')
      await expect(auxButton(page, 'sonar')).toContainText('80')
      await expect(auxButton(page, 'radio-sight.mk1')).toContainText('80')
      await expect(auxButton(page, 'sonar.mk2')).toBeDisabled()
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      continue
    }
    await expect(dialog.locator('[data-project] svg[aria-hidden="true"]')).toHaveCount(5)
    await expect(dialog.locator('[data-reward]:visible')).toHaveCount((await family.getAttribute('data-family')) === 'artillery' ? 20 : 15)
    if ((await family.innerText()).includes('未解放')) {
      await expect(info).toContainText('必要な研究')
      await expect(dialog.locator('[data-develop]')).toHaveCount(0)
    } else {
      await expect(dialog.locator('[data-develop="artillery-1.1@bore"]')).toContainText('開発済')
      await expect(dialog.locator('[data-develop="artillery-1.2@bore"]')).toContainText('60')
    }
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  }
  await dialog.getByRole('button', { name: '艦種開発', exact: true }).click()
  await expect(dialog.locator('.sd-hull-level svg')).toHaveCount(1)
  await dialog.getByRole('button', { name: '基礎研究', exact: true }).click()
  await expect(dialog.locator('.sd-base-tree [data-level] b')).toHaveText(['Lv.1', 'Lv.2', 'Lv.3', 'Lv.4', 'Lv.5'])
  await expect(dialog.locator('.sd-base-tree [data-specialty]')).toHaveCount(2)
  await expect(dialog.locator('.sd-tech-node svg')).toHaveCount(7)
  await expect(dialog.getByRole('button', { name: '砲撃 Lv.0', exact: true })).toBeVisible()
})

test('fleet research unlocks refits and escort selection on a narrow screen', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('battleship-campaign-v1', JSON.stringify({ credits: 2700 })))
  await openPort(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('[data-panel="tech"]').click()
  await page.getByRole('button', { name: '改装・僚艦', exact: true }).click()
  await page.locator('[data-project="frame-2"]').click()
  await expect(page.locator('[data-develop="frame-2"]')).toBeDisabled()
  for (const id of ['frame-1', 'frame-2', 'forward-1', 'aft-1', 'support-1', 'escort-1']) {
    await page.locator('button[data-family="' + id.split('-')[0] + '"]').click()
    const action = page.locator('[data-develop="' + id + '"]')
    await action.click()
    await expect(action).toBeDisabled()
    await expect(page.locator('[data-project="' + id + '"]')).toHaveAttribute('aria-pressed', 'true')
    if (id !== 'escort-1') await page.locator('[data-refit="' + id + '"]').click()
  }
  await expect(page.locator('.sd-project-info')).toContainText('編成可能')
  const position = (id: number) => page.locator(`[data-project="escort-${id}"]`).evaluate(button => {
    const { x, y, width, bottom } = button.getBoundingClientRect()
    return { center: x + width / 2, y, bottom }
  })
  const [root, left, right, lowerLeft, lowerRight] = await Promise.all([
    position(1), position(2), position(3), position(4), position(5),
  ])
  expect(root.bottom).toBeLessThan(left.y)
  expect(root.center).toBeCloseTo((left.center + right.center) / 2, 0)
  expect(left.center).toBeLessThan(right.center)
  expect(left.y).toBe(right.y)
  expect(left.bottom).toBeLessThan(lowerLeft.y)
  expect(lowerLeft.y).toBe(lowerRight.y)
  expect(lowerLeft.center).toBe(left.center)
  expect(lowerRight.center).toBe(right.center)
  await page.setViewportSize({ width: 320, height: 568 })
  expect(await page.locator('dialog[open]').evaluate(d => d.scrollWidth <= d.clientWidth)).toBe(true)
  await returnToPort(page)
  await enterDesigner(page)
  for (const view of ['side', 'plan']) {
    const drawing = page.locator('[data-refit-view="' + view + '"]')
    await expect(drawing).toHaveAttribute('d', /M.+L/)
    await expect(drawing).toHaveAttribute('pointer-events', 'none')
  }
  await returnToPort(page)
  await page.locator('[data-panel="fleet"]').click()
  await page.locator('[data-escort="escort-1"]').click()
  await expect(page.locator('[data-station="0"]')).toContainText('直衛駆逐艦')
  await page.reload()
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('battleship-campaign-v1')!))).toMatchObject({
    credits: 0, refits: ['frame-2', 'forward-1', 'aft-1', 'support-1'], escorts: ['escort-1'],
  })
})
