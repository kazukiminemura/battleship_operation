import { test, expect } from '@playwright/test'

test('title screen starts without creating the battlefield WebGL canvas', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('group', { name: '敵レベル' })).toBeVisible()
  await expect(page.locator('#game-canvas')).toBeVisible()
  await expect(page.locator('#three-battlefield-canvas')).toHaveCount(0)
})

test('canvas has nonzero dimensions', async ({ page }) => {
  await page.goto('/')
  const canvas = page.locator('canvas#game-canvas')
  const box = await canvas.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.width).toBeGreaterThan(0)
  expect(box!.height).toBeGreaterThan(0)
})

test('wheel, keys and buttons zoom the map while the viewport and HUD stay fixed', async ({ page }) => {
  await page.goto('/?debug=map')
  await expect(page.locator('#three-battlefield-canvas')).toBeVisible()
  const zoom = page.getByRole('group', { name: '戦場ズーム' })
  const reset = zoom.getByRole('button', { name: '初期倍率に戻す' })
  await expect(reset).toHaveText('1.00×')
  const viewport = () => page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio, visualViewport?.scale])
  const original = await viewport()
  const panel = await zoom.boundingBox()
  const barTop = await page.evaluate(async () => {
    const { commandLayout } = await import('/src/game/ui/command-layout.ts')
    return innerHeight - commandLayout(innerWidth).height
  })
  expect(panel?.x).toBe(12)
  expect(panel!.y + panel!.height).toBe(barTop - 8)
  await page.mouse.move(640, 340)
  await page.mouse.wheel(0, -100)
  await expect(reset).toHaveText('1.10×')
  await page.keyboard.press('Control+Minus')
  await expect(reset).toHaveText('1.00×')
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, 100)
  await page.keyboard.up('Control')
  await expect(reset).toHaveText('0.90×')
  await zoom.getByRole('button', { name: '戦場を縮小' }).click()
  await expect(reset).toHaveText('0.80×')
  await zoom.getByRole('button', { name: '戦場を拡大' }).click()
  await expect(reset).toHaveText('0.90×')
  expect(await viewport()).toEqual(original)
  expect(await zoom.boundingBox()).toEqual(panel)
  await reset.click()
  await expect(reset).toHaveText('1.00×')
  await page.evaluate(() => {
    for (let i = 0; i < 20; i++) document.querySelector<HTMLButtonElement>('#zoom-out')!.click()
  })
  await expect(reset).toHaveText('0.01×')
  await page.evaluate(() => {
    for (let i = 0; i < 30; i++) document.querySelector<HTMLButtonElement>('#zoom-in')!.click()
  })
  await expect(reset).toHaveText('4.00×')
  await reset.click()
  await expect(reset).toHaveText('1.00×')
  await page.keyboard.press('p')
  await expect(zoom).toBeHidden()
})

test('HUD text is visible', async ({ page }) => {
  await page.goto('/')
  // wait for game to render at least one frame
  await page.waitForTimeout(500)
  // The HUD is drawn on canvas, so we check for the canvas element and that the page loaded
  await expect(page.locator('canvas#game-canvas')).toBeVisible()
  // page title
  await expect(page).toHaveTitle('Battleship Operation')
})

test('Ctrl+Shift+D toggles the debug map and FPS counter, while D and Ctrl+D leave the mode unchanged', async ({ page }, info) => {
  await page.goto('/')
  const fps = page.locator('#debug-fps')
  await page.keyboard.press('d')
  await expect(fps).toBeHidden()
  await page.keyboard.press('Control+d')
  await expect(fps).toBeHidden()

  await page.keyboard.press('Control+Shift+KeyD')
  await expect(fps).toBeVisible()
  await expect(fps).toHaveText(/^\d+(?:\.\d+)? FPS$/, { timeout: 10000 })
  await page.screenshot({ path: info.outputPath('command-bar.png') })
  await page.keyboard.press('d')
  await expect(fps).toBeVisible()
  await page.keyboard.press('Control+d')
  await expect(fps).toBeVisible()

  await page.keyboard.press('Control+Shift+KeyD')
  await expect(fps).toBeHidden()
  await page.keyboard.press('Enter')
  await expect(page.locator('.home-port')).toBeVisible()
})

test('battle HUD shows one set of instruments and one direction per target', async ({ page }) => {
  await page.goto('/')
  const labels = await page.evaluate(async () => {
    const { HUD } = await import('/src/game/ui/hud.ts')
    const { createInitialState } = await import('/src/game/data/masterdata.ts')
    const { stepDetection } = await import('/src/game/simulation/detection.ts')
    const { FLAGSHIP_ID } = await import('/src/game/simulation/mission.ts')
    const canvas = document.createElement('canvas')
    canvas.width = 3840
    canvas.height = 2160
    const ctx = canvas.getContext('2d')!
    const text: string[] = []
    const draw = ctx.fillText.bind(ctx)
    ctx.fillText = (label, x, y, width) => {
      text.push(label)
      draw(label, x, y, width)
    }
    const hud = new HUD(canvas, (x: number, y: number) => [x, y])
    const state = createInitialState('destroyer', 10)
    const player = state.entities.get('ship.player')
    const boss = state.entities.get(FLAGSHIP_ID)
    if (player?.kind !== 'ship' || boss?.kind !== 'ship') throw new Error('Missing flagship in stage 10')
    player.angle = 359.9 * Math.PI / 180
    boss.pos = { ...player.pos, x: player.pos.x + 1 }
    hud.render(stepDetection(state), 0, 16000, true)
    return text
  })
  expect(labels.filter(label => label.includes('ボス出現'))).toHaveLength(1)
  expect(labels.some(label => label.includes('最寄りの敵艦'))).toBe(false)
  expect(labels.filter(label => label === '船首')).toHaveLength(1)
  expect(labels.some(label => label.startsWith('針路'))).toBe(false)
  expect(labels.some(label => label.includes(' kt → '))).toBe(true)
})

test('world chart plots the selected main gun at its actual range', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const { HUD } = await import('/src/game/ui/hud.ts')
    const { createInitialState } = await import('/src/game/data/masterdata.ts')
    const { WORLD_SIZE } = await import('/src/game/simulation/movement.ts')
    const { getWeaponConfig } = await import('/src/game/simulation/weapon-strategies.ts')
    const canvas = document.createElement('canvas')
    canvas.width = 1280
    canvas.height = 720
    const state = createInitialState()
    const player = state.entities.get('ship.player')
    if (player?.kind !== 'ship') throw new Error('Missing flagship')
    const slot = player.weapons.findIndex(w => w?.type === 'gun')
    const gun = player.weapons[slot]!
    const ctx = canvas.getContext('2d')!
    const arc = ctx.arc.bind(ctx)
    const radii: number[] = []
    ctx.arc = (...args) => { radii.push(args[2]); arc(...args) }
    new HUD(canvas).render(state, slot, WORLD_SIZE, true)
    return { radii, expected: getWeaponConfig(gun.id, gun.type).maxRange * 160 / WORLD_SIZE }
  })
  expect(result.radii).toContainEqual(expect.closeTo(result.expected, 5))
})

test('world chart view follows the camera and zoom inside the sea border', async ({ page }) => {
  await page.goto('/')
  const frames = await page.evaluate(async () => {
    const { HUD } = await import('/src/game/ui/hud.ts')
    const { createInitialState } = await import('/src/game/data/masterdata.ts')
    const canvas = document.createElement('canvas')
    canvas.width = 1280
    canvas.height = 720
    const ctx = canvas.getContext('2d')!
    const state = createInitialState()
    let zoom = 1
    let cameraX = 8000
    const hud = new HUD(canvas, undefined, (x: number, y: number) =>
      [cameraX + (x - 640) * 5 / zoom, 8000 + (y - 389) * 5 / zoom])
    const { commandLayout } = await import('/src/game/ui/command-layout.ts')
    const mapCenterY = canvas.height - commandLayout(canvas.width).height - 14 - 80
    const frames: number[][] = []
    const { systemRatings } = await import('/src/game/data/system-ratings.ts')
    const player = state.entities.get('ship.player')
    if (player?.kind !== 'ship') throw new Error('Missing flagship')
    // Without a sensor the chart occupies the rightmost panel. Fitting one moves it left.
    for (const [scale, x, radar] of [[1, 8000, false], [2, 8000, false], [2, 9000, false], [2, 9000, true]] as const) {
      player.systems = systemRatings(radar ? [{ partId: 'part.aux.radar' }] : [])
      zoom = scale
      cameraX = x
      hud.render(state, 0, 16000, true)
      const pixels = ctx.getImageData(radar ? 936 : 1108, mapCenterY, 160, 1).data
      const edges = []
      for (let i = 0; i < 160; i++) {
        if (pixels[i * 4]! > 150 && pixels[i * 4 + 2]! > 160) edges.push(i)
      }
      frames.push(edges)
    }
    return frames
  })
  expect(frames[0]).toEqual(expect.arrayContaining([48, 112]))
  expect(frames[1]).toEqual(expect.arrayContaining([64, 96]))
  expect(frames[2]).toEqual(expect.arrayContaining([74, 106]))
  expect(frames[3]).toEqual(expect.arrayContaining([74, 106]))
})

test('releasing left stops fire while the middle mouse button stays down', async ({ page }) => {
  await page.goto('/?debug=map')
  await page.evaluate(async () => {
    const { InputAdapter } = await import('/src/game/input/adapter.ts')
    const poll = InputAdapter.prototype.pollCommands
    InputAdapter.prototype.pollCommands = function (tick) {
      const commands = poll.call(this, tick)
      const order = commands.find(c => c.type === 'aim.slot' || c.type === 'fire.slot')
      if (order) document.documentElement.dataset.order = order.type
      return commands
    }
  })
  await expect(page.locator('#combat-zoom')).toBeVisible()
  await page.keyboard.press('1')
  await page.mouse.move(640, 340)
  await page.mouse.down()
  const root = page.locator('html')
  await expect(root).toHaveAttribute('data-order', 'fire.slot')
  await page.mouse.down({ button: 'middle' })
  await page.mouse.up()
  await expect(root).toHaveAttribute('data-order', 'aim.slot')
  await page.mouse.up({ button: 'middle' })
})

test('Space cycles once per press and P freezes weapon selection until resumed', async ({ page }) => {
  const hud = page.waitForResponse(r => r.url().split('?')[0]?.endsWith('/game/ui/hud.ts') === true)
  await page.goto('/?debug=map')
  await page.evaluate(async url => {
    const { HUD } = await import(/* @vite-ignore */ url)
    const render = HUD.prototype.render
    HUD.prototype.render = function (state: import('../../src/game/simulation/types').CombatState, slot: number, ...args: unknown[]) {
      document.documentElement.dataset.weapon = String(slot)
      const ship = state.entities.get('ship.player')
      if (ship?.kind !== 'ship') throw new Error('Missing flagship')
      document.documentElement.dataset.fireModes = ship.weapons.slice(0, 2).map(w => w.autoFire ? 'A' : 'M').join('')
      return render.call(this, state, slot, ...args)
    }
  }, (await hud).url())
  const slot = (n: number) => expect(page.locator('html')).toHaveAttribute('data-weapon', String(n))
  const zoom = page.locator('#combat-zoom')
  const modes = (value: string) => expect(page.locator('html')).toHaveAttribute('data-fire-modes', value)
  await slot(-1)
  await modes('AA')
  const speed = page.locator('#combat-speed')
  await speed.press('Space')
  await expect(speed).toHaveText('▶▶ 4×')
  await slot(-1)
  await speed.click()
  await page.keyboard.press('Space')
  await slot(0)
  await expect(speed).toHaveText('▶ 1×')
  await page.keyboard.press('0')
  await page.keyboard.press('1')
  await slot(0)
  await modes('MA')
  await page.keyboard.down('Space')
  await slot(1)
  await modes('AM')
  await page.keyboard.down('Space')
  await page.keyboard.up('Space')
  await page.keyboard.press('p')
  await expect(zoom).toBeHidden()
  await page.keyboard.press('Space')
  await page.keyboard.press('Alt+2')
  await page.keyboard.press('p')
  await expect(zoom).toBeVisible()
  await slot(1)
  await modes('AM')
  await page.keyboard.press('Space')
  await slot(2)
  await modes('AA')
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Space')
    await expect(page.locator('html')).not.toHaveAttribute('data-weapon', String(2 + i))
    if (await page.locator('html').getAttribute('data-weapon') === '-1') break
  }
  await slot(-1)
  await page.keyboard.press('Space')
  await slot(0)
  await modes('MA')
  await page.keyboard.press('1')
  await slot(-1)
  await page.mouse.click(200, 20)
  await modes('MA')
  await page.mouse.click(200, 20)
  await slot(-1)
  await modes('AA')
  await page.mouse.click(200, 66)
  await modes('MA')
  await page.keyboard.press('1')
  await slot(0)
  await page.keyboard.press('0')
  await slot(-1)
  await modes('MA')
  await page.keyboard.down('Alt')
  await page.keyboard.down('1')
  await page.keyboard.down('1')
  await page.keyboard.up('1')
  await page.keyboard.up('Alt')
  await modes('AA')
})

test('battle orders share the left edge and block shots only on the relocated panel', async ({ page }) => {
  await page.goto('/')
  const panels = await page.evaluate(async () => {
    const { HUD } = await import('/src/game/ui/hud.ts')
    const { BattleSequence } = await import('/src/game/ui/battle-sequence.ts')
    const { createInitialState } = await import('/src/game/data/masterdata.ts')
    const { stepDetection } = await import('/src/game/simulation/detection.ts')
    const { FLAGSHIP_ID } = await import('/src/game/simulation/mission.ts')
    const state = createInitialState('destroyer', 21)
    const player = state.entities.get('ship.player')
    const boss = state.entities.get(FLAGSHIP_ID)
    const enemy = [...state.entities.values()].find(e => e.kind === 'ship' && e.team === 'enemy' && e.id !== FLAGSHIP_ID)
    if (player?.kind !== 'ship' || boss?.kind !== 'ship' || enemy?.kind !== 'ship') {
      throw new Error('Stage 21 requires both flagships and another enemy ship')
    }
    boss.pos = { ...player.pos, x: player.pos.x + 2600 }
    enemy.pos = { ...player.pos, x: player.pos.x - 706 }
    state.rush = { charge: 35, score: 300, chain: 2, chainUntil: 60, best: 2, armed: false, until: 0, limit: 0 }
    state.bonus = {
      kind: 'intercept', status: 'complete', required: 1, reward: 750, progress: 1, initialKills: 0, deadline: 0,
    }
    const battle = stepDetection(state)
    return [[1280, 800], [390, 844], [844, 390]].map(([width, height]) => {
      const canvas = document.createElement('canvas')
      canvas.width = width!
      canvas.height = height!
      const ctx = canvas.getContext('2d')!
      const rows: { label: string, x: number, y: number }[] = []
      const draw = ctx.fillText.bind(ctx)
      ctx.fillText = (label, x, y, max) => {
        if (/^(敵旗艦撃沈|■ ボス出現|最寄りの敵艦|追加　)/.test(label)) rows.push({ label, x, y })
        draw(label, x, y, max)
      }
      const hud = new HUD(canvas, (x: number, y: number) => [x, y])
      hud.render(battle, 0, 16000, true)
      new BattleSequence().draw(canvas, battle)
      return {
        rows, blocked: rows.every(row => hud.containsPanel(row.x, row.y)),
        centreFree: !hud.containsPanel(canvas.width / 2, 170),
      }
    })
  })
  for (const [index, panel] of panels.entries()) {
    expect(panel.rows).toHaveLength(4)
    expect(panel.rows.map(row => row.x)).toEqual(Array(4).fill(index === 0 ? 22 : 16))
    expect(panel.rows[0]!.y).toBeGreaterThan(index === 0 ? 310 : 101)
    expect(panel.blocked).toBe(true)
    if (index === 0) expect(panel.centreFree).toBe(true)
  }
})
