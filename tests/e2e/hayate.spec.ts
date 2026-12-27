import { expect, test } from '@playwright/test'

test('デバッグ海域ではミサイル艇の固定兵装を使用できる', async ({ page }) => {
  const hud = page.waitForResponse(response => new URL(response.url()).pathname === '/src/game/ui/hud.ts')
  await page.goto('/?debug=map&ship=hayate')
  await page.evaluate(async url => {
    const { HUD }: typeof import('/src/game/ui/hud.ts') = await import(url)
    const render = HUD.prototype.render
    HUD.prototype.render = function (state, ...args) {
      const player = state.entities.get('ship.player')
      if (player?.kind !== 'ship') throw new Error('Missing flagship')
      document.body.dataset.playerHull = player.templateId
      document.body.dataset.battery = player.weapons.map(weapon => weapon.type).join(',')
      return render.call(this, state, ...args)
    }
  }, (await hud).url())
  await expect(page.locator('body')).toHaveAttribute('data-player-hull', 'hull.hayate.07')
  await expect(page.locator('body')).toHaveAttribute('data-battery', 'gun,missile,secondary')
})
