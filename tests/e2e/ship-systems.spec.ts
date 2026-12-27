import { expect, test } from '@playwright/test'
import type { ProjectileEntity } from '../../src/game/simulation/types'

test('sonar reports approaching hostile torpedoes and the shield shows remaining HP', async ({ page }, info) => {
  await page.goto('/')
  const results = await page.evaluate(async () => {
    const { HUD } = await import('/src/game/ui/hud.ts')
    const { createInitialState } = await import('/src/game/data/masterdata.ts')
    const { initialProgress, outfitFleet } = await import('/src/game/campaign/progress.ts')
    const { HULL_CATALOG } = await import('/src/game/data/hull-catalog.ts')
    const { defaultHLGDesign, equipAuxiliary, HLG_PART_BY_ID } = await import('/src/designer/hlg-system.ts')
    const { stepDetection } = await import('/src/game/simulation/detection.ts')
    const { applyDamage } = await import('/src/game/simulation/damage.ts')
    const hull = HULL_CATALOG.find(h => h.shipType === 'battleship')
    const barrier = HLG_PART_BY_ID['part.aux.em-barrier']
    if (!hull || !barrier) throw new Error('Missing battleship or EM barrier in test loadout')
    const design = equipAuxiliary(hull, defaultHLGDesign(hull), barrier)
    const state = outfitFleet(createInitialState('battleship'), initialProgress(), design)
    const own = state.entities.get('ship.player')
    if (own?.kind !== 'ship') throw new Error('Missing player ship')
    state.entities.set(own.id, applyDamage(own, 10, 0))
    const shot: ProjectileEntity = {
      id: 'incoming', kind: 'projectile', ownerId: 'ship.enemy.boat.01', weaponType: 'torpedo',
      pos: { ...own.pos, x: own.pos.x + 550 }, vel: { x: -5, y: 0, z: 0 }, destroyed: false,
      lifetime: 120, initialLifetime: 120, maxHeight: 0, damage: 100,
    }
    state.entities.set(shot.id, shot)
    state.entities.set('missile', { ...shot, id: 'missile', weaponType: 'missile',
      pos: { ...own.pos, x: own.pos.x - 950 }, vel: { x: 22, y: 0, z: 0 } })
    state.entities.set('second', { ...shot, id: 'second', weaponType: 'missile',
      pos: { ...own.pos, y: own.pos.y + 1000 }, vel: { x: 0, y: -22, z: 0 } })
    const canvas = document.createElement('canvas')
    canvas.width = 1280
    canvas.height = 720
    canvas.style.background = '#123044'
    document.body.replaceChildren(canvas)
    const ctx = canvas.getContext('2d')!
    const hud = new HUD(canvas, (x, y) => [x, y])
    const labels: string[] = []
    const draw = ctx.fillText.bind(ctx)
    ctx.fillText = (text, ...args) => { labels.push(text); draw(text, ...args) }
    const detected = stepDetection(state)
    hud.render(detected, 0, 16000, false)
    return labels
  })
  expect(results).toContainEqual(expect.stringMatching(/魚雷接近.*→.*550m/))
  expect(results).toContainEqual(expect.stringMatching(/ミサイル接近.*←.*950m/))
  expect(results).toContain('▲1080m')
  expect(results).toContain('◆600m')
  expect(results).toContain('レーダー最大')
  expect(results).toContain('10.0km')
  expect(results).toContain('目視・駆逐艦')
  expect(results).toContain('11.8km')
  expect(results).toContain('35.0km')
  expect(results).toContainEqual(expect.stringMatching(/防壁.*40 \/ 50/))
  await page.locator('canvas').screenshot({ path: info.outputPath('sonar.png') })
})
