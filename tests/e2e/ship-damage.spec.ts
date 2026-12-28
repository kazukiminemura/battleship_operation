import { expect, test } from '@playwright/test'

test('a visible hit tears the actual hull, the wreck splits, then a fresh sortie resets both', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const { createInitialState } = await import('/src/game/data/masterdata.ts')
    const { ChaseCamera } = await import('/src/game/rendering/chase-camera.ts')
    const { ThreeBattlefieldRenderer } = await import('/src/game/rendering/three-battlefield-renderer.ts')
    const { HullDamageLog } = await import('/src/game/rendering/hull-damage.ts')
    const { shipContactDimensions } = await import('/src/game/simulation/ship-contact.ts')
    const { FLAGSHIP_ID } = await import('/src/game/simulation/mission.ts')
    const canvas = document.createElement('canvas')
    document.body.replaceChildren(canvas)
    const damage = new HullDamageLog()
    const renderer = new ThreeBattlefieldRenderer(canvas, damage)
    const sea = document.querySelector<HTMLCanvasElement>('#three-battlefield-canvas')!
    const sample = canvas.getContext('2d', { willReadFrequently: true })!
    const state = createInitialState('battleship', 60)
    const player = state.entities.get('ship.player')
    const enemy = state.entities.get(FLAGSHIP_ID)
    if (player?.kind !== 'ship' || enemy?.kind !== 'ship') throw new Error('Missing ships')
    player.angle = 0
    player.pos = { x: 8000, y: 10000, z: 0 }
    const length = shipContactDimensions(player).length
    enemy.pos = { ...player.pos, x: player.pos.x + length * 4 }
    enemy.angle = -Math.PI / 2
    state.entities = new Map([[player.id, player], [enemy.id, enemy]])
    state.mapObstacles = []
    state.weather = 'clear'
    const chase = new ChaseCamera()
    const render = (progress?: number, reduced = false) => {
      chase.follow(player, state.tick, innerWidth, innerHeight, 1.2)
      const sinking = progress === undefined ? new Map() : new Map([[enemy, progress]])
      renderer.render(state, progress === undefined ? [player, enemy] : [player], false, { scale: 1, tiltFactor: .6 },
        chase.project.bind(chase), chase.unproject.bind(chase), sinking, chase, [], reduced, state.eventLog)
      // Read pixels before the browser presents and clears the WebGL buffer.
      sample.drawImage(sea, 0, 0, 256, 144)
      return sample.getImageData(0, 0, 256, 144).data
    }
    render()
    const intact = render()
    const playerModel = renderer.shipModel(player.id)!
    const bossModel = renderer.shipModel(enemy.id)!
    state.tick = 3
    player.hp = Math.round(player.maxHp * .32)
    state.eventLog = [{
      tick: 3, type: 'weapon.hit', sourceId: enemy.id, targetId: player.id, damage: player.maxHp - player.hp,
      position: { ...player.pos, x: player.pos.x - .31 * length }, weaponId: 'weapon.gun.460mm',
    }]
    damage.record(state)
    render()
    const scar = !!playerModel.getObjectByName('torn-plating')
    const burning = renderer.detailedFires.has(player.id)
    state.tick = 40
    enemy.destroyed = true
    enemy.hp = 0
    state.eventLog = [{ tick: 8, type: 'entity.destroyed', targetId: enemy.id, position: enemy.pos }]
    const broken = render(.5)
    const bow = bossModel.getObjectByName('fractured-bow')!
    const stern = bossModel.getObjectByName('fractured-stern')!
    const gap = bow.position.x - stern.position.x
    const fragments = !!bossModel.getObjectByName('ejected-armour')
    render(.5, true)
    const calm = !bossModel.getObjectByName('ejected-armour') && !bossModel.getObjectByName('fractured-bow')
    render(.6)
    state.tick = 0
    state.eventLog = []
    player.hp = player.maxHp
    enemy.destroyed = false
    enemy.hp = enemy.maxHp
    damage.record(state)
    render()
    const restored = !playerModel.getObjectByName('torn-plating') && !bossModel.getObjectByName('fractured-stern')
      && !renderer.detailedFires.size && bossModel.getObjectByName(enemy.superweapon!)?.visible
    const changed = broken.reduce((n, b, i) => n + Number(Math.abs(b - intact[i]!) > 20), 0)
    return { scar, burning, gap, fragments, calm, restored, changed, gl: sea.getContext('webgl2')!.getError() }
  })
  expect(errors).toEqual([])
  expect(result).toMatchObject({ scar: true, burning: true, fragments: true, calm: true, restored: true, gl: 0 })
  expect(result.gap).toBeGreaterThan(0)
  expect(result.changed).toBeGreaterThan(100)
})
