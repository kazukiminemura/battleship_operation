import { chromium } from '@playwright/test'

// Render the production model and the actual default designer loadouts, not mock geometry.
const baseURL = process.env.BASE_URL ?? 'http://127.0.0.1:5173'
const browser = await chromium.launch()
const page = await browser.newPage({ baseURL, viewport: { width: 1440, height: 900 } })
const errors = []
const blenderOnly = process.argv.includes('--blender')
const prefix = blenderOnly ? 'blender' : 'historical'
page.on('pageerror', error => errors.push(error.message))
try {
  for (const variant of ['designer', 'combat']) for (const type of (blenderOnly ? ['battleship'] : ['destroyer', 'cruiser', 'battleship'])) {
    await page.goto('/')
    const result = await page.evaluate(async ({type, variant}) => {
      const { ThreeShipDesignerRenderer } = await import('/src/game/rendering/three-ship-designer-renderer.ts')
      const { HULL_CATALOG } = await import('/src/game/data/hull-catalog.ts')
      const { defaultHLGDesign, towerMountFromHLG, designLayoutFromHLG } = await import('/src/designer/hlg-system.ts')
      const hull = HULL_CATALOG.find(h => h.shipType === type)
      const design = defaultHLGDesign(hull)
      const host = document.createElement('div')
      host.style.cssText = 'position:fixed;inset:0'
      document.body.append(host)
      const renderer = new ThreeShipDesignerRenderer()
      renderer.setViewportFromElement(host)
      const layout = designLayoutFromHLG(hull, design)
      let config = { hull, towerMount: towerMountFromHLG(hull, design), armorBonus: 0, ...layout }
      if (variant === 'combat') {
        const { createInitialState } = await import('/src/game/data/masterdata.ts')
        const { combatShipPreviewConfig } = await import('/src/game/rendering/combat-ship-config.ts')
        config = combatShipPreviewConfig(createInitialState(type).entities.get('ship.player'))
      }
      renderer.show(config)
      let frames = 0
      return new Promise(resolve => {
        function draw() {
          renderer.update()
          requestAnimationFrame(draw)
          if (++frames === 8) resolve({ type, variant, weapons: config.weapons.length, tower: config.towerMount })
        }
        draw()
      })
    }, {type, variant})
    await page.screenshot({ path: `test-results/ships/${prefix}-${type}-${variant}.png` })
    console.log(JSON.stringify(result))
    if (blenderOnly && variant === 'combat') {
      await page.mouse.move(720, 450)
      await page.mouse.wheel(0, -250)
      await page.waitForTimeout(500)
      await page.screenshot({ path: 'test-results/ships/blender-battleship-detail.png' })
    }
  }
  await page.goto('/?debug=map')
  await page.waitForTimeout(1200)
  await page.screenshot({ path: `test-results/ships/${prefix}-combat.png` })
  if (errors.length) throw new Error(errors.join('\n'))
} finally {
  await browser.close()
}
