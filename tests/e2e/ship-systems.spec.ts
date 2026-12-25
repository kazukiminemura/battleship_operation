import { expect, test } from '@playwright/test'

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
    let design = defaultHLGDesign(hull)
    for (const id of ['sonar', 'em-barrier']) design = equipAuxiliary(hull, design, HLG_PART_BY_ID['part.aux.' + id])
    const state = outfitFleet(createInitialState('battleship'), initialProgress(), design)
    const own = state.entities.get('ship.player')
    state.entities.set(own.id, applyDamage(own, 10, 0))
    const shot = {
      id: 'incoming', kind: 'projectile', ownerId: 'ship.enemy.destroyer.01', weaponType: 'torpedo',
      pos: { ...own.pos, x: own.pos.x + 550 }, vel: { x: -5, y: 0, z: 0 }, destroyed: false,
      lifetime: 120, initialLifetime: 120, maxHeight: 0, damage: 100,
    }
    state.entities.set(shot.id, shot)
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
    hud.render(stepDetection(state), 0, 16000, false)
    return labels
  })
  expect(results).toContainEqual(expect.stringMatching(/魚雷接近.*→.*550m/))
  expect(results).toContainEqual(expect.stringMatching(/防壁.*40 \/ 50/))
  await page.locator('canvas').screenshot({ path: info.outputPath('sonar.png') })
})
