import { expect, test } from '@playwright/test'

test('a chase salvo lights the ship, trails over the sea and lands in a plume', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  const frames = await page.evaluate(async () => {
    const { CanvasRenderer } = await import('/src/game/rendering/canvas.ts')
    const { createInitialState } = await import('/src/game/data/masterdata.ts')
    const { withTurretGeometry } = await import('/src/game/rendering/turret-geometry.ts')
    const { fireWeaponAtSlot } = await import('/src/game/simulation/weapons.ts')
    const { SeededRandom } = await import('/src/game/simulation/random.ts')
    const { stepProjectiles } = await import('/src/game/simulation/projectiles.ts')
    const { waterReady } = await import('/src/game/rendering/water-impact.ts')
    const { muzzleReady } = await import('/src/game/rendering/muzzle-art.ts')
    const { chaseArt } = await import('/src/game/rendering/chase-art.ts')
    await Promise.all([waterReady, muzzleReady, chaseArt().ready])
    const { shells: atlas, smoke, water, wake, energy, ordnance } = chaseArt()
    if (![atlas, smoke, water, wake, energy, ordnance].every(image => image?.naturalWidth)) {
      throw new Error('Missing chase artwork')
    }
    const canvas = document.createElement('canvas')
    document.body.replaceChildren(canvas)
    const renderer = new CanvasRenderer(canvas)
    renderer.setChaseCamera(true)
    const initial = withTurretGeometry(createInitialState('battleship'))
    const ship = initial.entities.get('ship.player')
    if (ship?.kind !== 'ship') throw new Error('Missing player')
    ship.angle = 0
    initial.entities = new Map([[ship.id, ship]])
    initial.mapObstacles = []
    const rng = new SeededRandom(4)
    const target = { x: ship.pos.x + 2450, y: ship.pos.y + 1550, z: 0 }
    let state = fireWeaponAtSlot(initial, ship.id, 0, target, rng)
    const shells = [...state.entities.values()].filter(e => e.kind === 'projectile')
    if (!shells.length) throw new Error('No main battery salvo')
    const last = Math.max(...shells.map(s => s.lifetime))
    const overlay = canvas.getContext('2d')!
    const sample = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
    const count = (pixels: ImageData, warm: boolean) => {
      let n = 0
      const { data } = pixels
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3]! > 45 && (warm ? data[i]! > data[i + 2]! + 55 : data[i + 2]! > 130)) n++
      }
      return n
    }
    renderer.recordEffects(state)
    const frame = (tick: number, weather: 'clear' | 'night' = 'clear') => {
      while (state.tick < tick) {
        state = stepProjectiles({ ...state, tick: state.tick + 1, eventLog: [] }, rng)
        renderer.recordEffects(state)
      }
      renderer.followPlayer(ship, tick)
      renderer.render({ ...state, weather })
      // Read the WebGL surface separately so a bright 2D flash cannot pass as illumination.
      const sea = document.querySelector<HTMLCanvasElement>('#three-battlefield-canvas')!
      sample.drawImage(sea, 540, 355, 240, 140, 0, 0, 240, 140)
      return {
        light: count(sample.getImageData(0, 0, 240, 140), true),
        flash: count(overlay.getImageData(640, 365, 90, 85), true),
        flight: count(overlay.getImageData(748, 320, 108, 55), true),
        spray: count(overlay.getImageData(868, 220, 160, 100), false),
      }
    }
    return {
      fired: frame(1), airborne: frame(22), impact: frame(last + 7),
      moonlit: frame(last + 7, 'night'), clear: frame(last + 41),
    }
  })
  expect(frames.fired.light).toBeGreaterThan(frames.airborne.light + 25)
  expect(frames.fired.flash).toBeGreaterThan(frames.airborne.flash + 50)
  expect(frames.airborne.flight).toBeGreaterThan(5)
  expect(frames.impact.spray).toBeGreaterThan(frames.clear.spray + 100)
  expect(frames.moonlit.spray).toBeLessThan(frames.impact.spray)
  expect(frames.moonlit.spray).toBeGreaterThan(frames.clear.spray)
})

test('the chase view distinguishes laser light and missile exhaust', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const { ChaseCamera } = await import('/src/game/rendering/chase-camera.ts')
    const { chaseArt } = await import('/src/game/rendering/chase-art.ts')
    const { renderProjectile } = await import('/src/game/rendering/weapon-effects.ts')
    const { renderEnergyImpacts } = await import('/src/game/rendering/energy-traces.ts')
    const { createInitialState } = await import('/src/game/data/masterdata.ts')
    const { withTurretGeometry } = await import('/src/game/rendering/turret-geometry.ts')
    const { fireWeaponAtSlot } = await import('/src/game/simulation/weapons.ts')
    const { SeededRandom } = await import('/src/game/simulation/random.ts')
    const { stepProjectiles } = await import('/src/game/simulation/projectiles.ts')
    await chaseArt().ready
    const canvas = document.createElement('canvas')
    canvas.width = 1280
    canvas.height = 720
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    const chase = new ChaseCamera()
    const project = chase.project.bind(chase)
    const view = { ctx, chase, project, iso: { scale: 1, tiltFactor: .6 } }
    function frame(id: string, type: 'missile' | 'gun', tick: number) {
      const base = withTurretGeometry(createInitialState('destroyer', 1, [
        { id, type, ammo: 24, barrels: 1, mount: { x: 0, y: -.57 } },
      ]))
      const player = base.entities.get('ship.player')
      if (player?.kind !== 'ship') throw new Error('Missing ship')
      player.angle = 0
      base.mapObstacles = []
      base.entities = new Map([[player.id, player]])
      const rng = new SeededRandom(4)
      const target = { x: player.pos.x + 820, y: player.pos.y + 485, z: 0 }
      let state = fireWeaponAtSlot(base, player.id, 0, target, rng)
      for (let i = 1; i <= tick; i++) state = stepProjectiles({ ...state, tick: i }, rng)
      chase.follow(player, tick, 1280, 720, 1.25)
      ctx.clearRect(0, 0, 1280, 720)
      renderEnergyImpacts(ctx, project, state.eventLog, tick, chase)
      for (const p of state.entities.values()) {
        if (p.kind === 'projectile' && !p.destroyed) renderProjectile(view, p, state)
      }
      const data = ctx.getImageData(0, 0, 1280, 720).data
      let warm = 0, smoke = 0
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3]! < 18) continue
        if (data[i]! > data[i + 2]! + 45) warm++
        if (data[i + 2]! > 150) smoke++
      }
      return { warm, smoke }
    }
    return {
      laser: frame('weapon.gun.laser', 'gun', 4),
      missile: frame('weapon.missile.antiship.dd', 'missile', 18),
    }
  })
  expect(result.laser.warm).toBeGreaterThan(150)
  expect(result.missile.warm).toBeGreaterThan(5)
  expect(result.missile.smoke).toBeGreaterThan(150)
})

test('torpedoes and wakes remain on the sea behind both the player and a crossing ship', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/')
  const pixels = await page.evaluate(async () => {
    const { CanvasRenderer } = await import('/src/game/rendering/canvas.ts')
    const { chaseArt } = await import('/src/game/rendering/chase-art.ts')
    const { createInitialState } = await import('/src/game/data/masterdata.ts')
    const { withTurretGeometry } = await import('/src/game/rendering/turret-geometry.ts')
    const { fireWeaponAtSlot } = await import('/src/game/simulation/weapons.ts')
    const { SeededRandom } = await import('/src/game/simulation/random.ts')
    const { stepProjectiles } = await import('/src/game/simulation/projectiles.ts')
    await chaseArt().ready
    const canvas = document.createElement('canvas')
    document.body.replaceChildren(canvas)
    const renderer = new CanvasRenderer(canvas)
    const base = withTurretGeometry(createInitialState('destroyer', 1, [
      { id: 'weapon.torpedo.610mm.dd', type: 'torpedo', ammo: 24, barrels: 4, mount: { x: 0, y: -.57 } },
    ]))
    const player = base.entities.get('ship.player')
    const ally = createInitialState('battleship', 1).entities.get('ship.player')
    if (player?.kind !== 'ship' || ally?.kind !== 'ship') throw new Error('Missing ship')
    player.angle = 0
    base.mapObstacles = []
    base.entities = new Map([[player.id, player]])
    const rng = new SeededRandom(4)
    const target = { x: player.pos.x + 820, y: player.pos.y + 485, z: 0 }
    let state = fireWeaponAtSlot(base, player.id, 0, target, rng)
    for (let i = 1; i <= 41; i++) state = stepProjectiles({ ...state, tick: i, eventLog: [] }, rng)
    // Insert the occluder after the salvo so collision handling cannot remove it.
    state.entities.set('ship.ally', { ...ally, id: 'ship.ally', angle: Math.PI / 2,
      pos: { x: player.pos.x + 235, y: player.pos.y + 129, z: 0 } })
    const ships = new Map([...state.entities].filter(([, e]) => e.kind === 'ship'))
    const copy = document.createElement('canvas')
    copy.width = 1280
    copy.height = 720
    const ctx = copy.getContext('2d', { willReadFrequently: true })!
    function frame(firing: boolean) {
      renderer.render({ ...state, entities: firing ? state.entities : ships })
      ctx.drawImage(document.querySelector<HTMLCanvasElement>('#three-battlefield-canvas')!, 0, 0)
      ctx.drawImage(canvas, 0, 0)
      return ctx.getImageData(0, 0, 1280, 720).data
    }
    const compare = (chase: boolean) => {
      renderer.setChaseCamera(chase)
      renderer.setZoom(chase ? 1.25 : 3)
      renderer.followPlayer(player, state.tick)
      const salvo = frame(true)
      const empty = frame(false)
      function changes(left: number, top: number, right: number, bottom: number) {
        let count = 0
        for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
          const i = (y * 1280 + x) * 4
          if (Math.abs(salvo[i]! - empty[i]!) > 8) count++
        }
        return count
      }
      return {
        player: chase ? changes(627, 410, 653, 490) : changes(655, 439, 661, 444),
        ally: chase ? changes(690, 345, 890, 385) : changes(690, 480, 710, 495),
        water: chase ? changes(670, 391, 830, 428) : changes(0, 0, 1280, 720),
      }
    }
    return { chase: compare(true), tactical: compare(false) }
  })
  expect(pixels.chase.player).toBe(0)
  expect(pixels.chase.ally).toBe(0)
  expect(pixels.chase.water).toBeGreaterThan(300)
  expect(pixels.tactical.player).toBe(0)
  expect(pixels.tactical.ally).toBe(0)
  expect(pixels.tactical.water).toBeGreaterThan(10)
})
