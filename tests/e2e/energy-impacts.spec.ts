import { expect, test } from '@playwright/test'

test('energy impacts render in both views and expire without changing combat events', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  await page.goto('/')
  const draw = await page.evaluateHandle(async () => {
    const { CanvasRenderer } = await import('/src/game/rendering/canvas.ts')
    const { createInitialState } = await import('/src/game/data/masterdata.ts')
    const { blastReady } = await import('/src/game/rendering/blast-art.ts')
    await blastReady
    const canvas = document.createElement('canvas')
    canvas.style.cssText = 'position:absolute;inset:0'
    document.body.replaceChildren(canvas)
    const renderer = new CanvasRenderer(canvas)
    const state = createInitialState('battleship', 1)
    const player = state.entities.get('ship.player')
    if (player?.kind !== 'ship') throw Error('Missing flagship')
    state.entities = new Map([[player.id, player]])
    state.mapObstacles = []
    state.weather = 'clear'
    player.angle = 0
    player.pos = { x: 8000, y: 8000, z: 0 }
    const ids = ['weapon.gun.laser.focus', 'weapon.gun.laser', 'weapon.gun.railgun', 'weapon.gun.wave']
    const draw = (chase: boolean, age: number) => {
      renderer.setChaseCamera(chase)
      state.tick = (chase ? 1000 : 100) + age
      renderer.followPlayer(player, state.tick)
      state.eventLog = age > 120 ? [] : ids.map((weaponId, i) => {
        const d = (i - 1.5) * (chase ? 230 : 170)
        const position = chase ? { x: 8680, y: 8000 + d, z: 0 } : { x: 7890 + d, y: 7890 - d, z: 0 }
        return { type: i >= 2 && age === 6 ? 'weapon.missed' : 'weapon.hit',
          sourceId: player.id, targetId: 'test.' + i, tick: state.tick - age, launchPosition: player.pos, position, weaponId }
      })
      const original = JSON.stringify(state.eventLog)
      renderer.render(state, undefined, null, 7)
      if (renderer['impacts'].count !== (age > 120 ? 0 : 4)) throw Error('Unexpected impact count')
      if (JSON.stringify(state.eventLog) !== original) throw Error('Rendering mutated the events')
    }
    return draw
  })
  for (const chase of [false, true]) {
    for (const age of [6, 126]) {
      await draw.evaluate((render, args) => render(args.chase, args.age), { chase, age })
      if (age === 6) await page.screenshot({ path: info.outputPath(chase ? 'chase.png' : 'chart.png') })
    }
  }
  expect(errors).toEqual([])
})
