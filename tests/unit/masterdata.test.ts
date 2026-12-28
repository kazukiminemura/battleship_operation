import { campaignStory } from '../../src/game/data/campaign-story'
import coasts from '../../src/game/data/campaign-coasts.json'
import { CHART_SCALE, chartPoint } from '../../src/game/data/sea-scale'
import { shipContact } from '../../src/game/simulation/ship-contact'
import { hullTouchesLand } from '../../src/game/simulation/shore-contact'
import { isOnLand } from '../../src/game/simulation/movement'
import { describe, expect, it } from 'vitest'
import { createDebugState, createInitialState, STATIC_DATA, type PlayerShipType } from '../../src/game/data/masterdata'
import { getHullsByClass, getUnlockedHulls, HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { MAX_WEAPON_SLOTS, type BuildingEntity, type ShipEntity } from '../../src/game/simulation/types'
import { WORLD_SIZE } from '../../src/game/simulation/movement'

function playerOf(type: PlayerShipType): ShipEntity {
  const state = createInitialState(type)
  return state.entities.get('ship.player') as ShipEntity
}

describe('createInitialState', () => {
  it('creates a destroyer player ship by default', () => {
    const player = createInitialState().entities.get('ship.player') as ShipEntity

    expect(player.templateId).toBe('hull.destroyer.basic')
    expect(player.maxSpeed).toBe(6.25)
    expect(player.weapons[0]).toMatchObject({ name: '10cm 30口径砲', ammo: 130 * 2 * 3 })
    expect(player.weapons[0]?.mounts).toHaveLength(2)
    expect(player.weapons[3]).toMatchObject({ name: '12.7cm 30口径砲', ammo: 103 * 3 })
    expect(player.weapons[3]?.mounts).toHaveLength(1)
    expect(player.weapons.every(w => w.autoFire)).toBe(true)
    expect(player.autoPilot).toBe(true)
  })

  it('creates each selectable player ship type with distinct stats', () => {
    const destroyer = playerOf('destroyer')
    const cruiser = playerOf('cruiser')
    const battleship = playerOf('battleship')

    expect(destroyer.templateId).toBe('hull.destroyer.basic')
    expect(cruiser.templateId).toBe('hull.cruiser.player')
    expect(battleship.templateId).toBe('hull.battleship.basic')

    expect(destroyer.maxSpeed).toBeGreaterThan(cruiser.maxSpeed)
    expect(cruiser.maxSpeed).toBeGreaterThan(battleship.maxSpeed)
    expect(battleship.maxHp).toBeGreaterThan(cruiser.maxHp)
    expect(cruiser.maxHp).toBeGreaterThan(destroyer.maxHp)
    const light = 'weapon.gun.100mm.l30'
    const heavy = 'weapon.gun.127mm.l30'
    const support = ['weapon.torpedo.533mm.basic', 'weapon.aa.20mm.dd']
    expect(destroyer.weapons.map(w => w.id)).toEqual([light, ...support, heavy, 'weapon.torpedo.depth'])
    expect(cruiser.weapons.map(w => w.id)).toEqual([
      'weapon.gun.203mm.l50', 'weapon.secondary.127mm.dual', 'weapon.torpedo.610mm.oxygen', 'weapon.aa.machinegun.25mm.2',
    ])
    expect(battleship.weapons.map(w => w.id)).toEqual([
      'weapon.gun.460mm.l45', 'weapon.gun.155mm.l60', 'weapon.secondary.127mm.dual', 'weapon.aa.machinegun.25mm.3',
    ])
    expect(cruiser.weapons[0]!.mounts?.map(m => m.barrels)).toEqual([2, 2, 2, 2, 2])
    expect(battleship.weapons[0]!.mounts?.map(m => m.barrels)).toEqual([3, 3, 3])
  })

  it('places stage one enemies for arcade-style combat', () => {
    const state = createInitialState()
    const enemies = [...state.entities.values()].filter(
      e => e.kind === 'ship' && (e as ShipEntity).team === 'enemy',
    ) as ShipEntity[]

    expect(state.stage).toBe(1)
    expect(state.maxStage).toBe(60)
    expect(enemies).toHaveLength(5)
    const ys = enemies.map(e => e.pos.y - STATIC_DATA.stages[0]!.origin.y)
    expect(ys.every(y => y >= 6000 * CHART_SCALE && y < 8200 * CHART_SCALE)).toBe(true)
  })

  it('scales both voyages and the seabed objective without moving the debug fleet', () => {
    expect(WORLD_SIZE).toBe(96_000)
    const first = createInitialState()
    expect(first.entities.get('ship.player')).toMatchObject({ pos: { x: 48_640, y: 54_260 } })
    expect(first.mapObstacles.find(o => o.port)).toMatchObject({ x: 56_640, y: 47_860, rx: 900, ry: 610 })
    expect(createInitialState('destroyer', 4).entities.get('building.stage4.seabed'))
      .toMatchObject({ pos: { x: 47_700, y: 50_100 } })
    expect(STATIC_DATA.stages[37]!.deployment).toMatchObject({ x: 67_400, y: 46_200 })
    expect(STATIC_DATA.stages[59]!.boss).toEqual({ x: 60_400, y: 30_600 })
    expect(createDebugState().entities.get('ship.player')).toMatchObject({ pos: { x: 8000, y: 15000 } })
  })

  it('places destructible buildings on the airfield and naval station', () => {
    const state = createInitialState()
    const buildings = [...state.entities.values()].filter(e => e.kind === 'building') as BuildingEntity[]

    expect(buildings).toHaveLength(21)
    expect(buildings.some(b => b.templateId === 'building.battery')).toBe(true)
    expect(buildings.filter(b => b.templateId === 'building.port.tank')).toHaveLength(10)
    expect(buildings.filter(b => b.templateId === 'building.port.warehouse')).toHaveLength(8)
    expect(buildings.map(b => b.id)).toContain('building.stage1.airfield')
    expect(buildings.map(b => b.id)).toContain('building.stage1.command')
    expect(buildings.every(b => b.team === 'enemy')).toBe(true)
    expect(buildings.every(b => b.hp > 0 && !b.destroyed)).toBe(true)
  })

  it('defines valid hulls and keeps only the convoy transport unarmed', () => {
    for (const [id, ship] of Object.entries(STATIC_DATA.ships)) {
      expect(ship.id).toBe(id)
      expect(ship.hp, id).toBeGreaterThan(0)
      expect(ship.maxSpeed, id).toBeGreaterThan(0)
      expect(ship.turnRate, id).toBeGreaterThan(0)
      expect(ship.weapons.length === 0, id).toBe(id === 'hull.enemy.transport')
      expect(ship.weapons.length, id).toBeLessThanOrEqual(MAX_WEAPON_SLOTS)
      for (const weapon of ship.weapons) expect(weapon.name, id).toMatch(/\S/)
    }
  })

  it('starts with four base hulls and unlocks later designs as stages advance', () => {
    expect(getUnlockedHulls(1).map(h => h.templateId)).toEqual([
      'hull.destroyer.basic', 'hull.cruiser.player', 'hull.battleship.basic', 'hull.cruiser.light',
    ])
    expect(getHullsByClass('battleship', 2).map(h => h.templateId)).toEqual(['hull.battleship.basic', 'hull.bb.yukimura'])
    expect(getHullsByClass('destroyer', 3)).toHaveLength(2)
    expect(getUnlockedHulls(10)).toEqual(HULL_CATALOG)
  })

  it('includes the special battleship Snowmura', () => {
    const template = STATIC_DATA.ships['hull.bb.yukimura']
    const catalog = HULL_CATALOG.find(h => h.templateId === 'hull.bb.yukimura')

    expect(template).toBeDefined()
    if (!template) throw new Error('Snowmura template missing')
    expect(template.weapons.map(w => w.id)).toEqual(playerOf('battleship').weapons.map(w => w.id))
    expect(template.hp).toBe(1800)
    expect(catalog?.name).toBe('雪村')
    expect(catalog?.shipType).toBe('battleship')
    expect(catalog?.minStage).toBe(2)
  })

  it.each([10, 20, 30, 40, 50, 60])('ends each phase with a fleet battle at stage %i', stage => {
    expect(STATIC_DATA.stages).toHaveLength(60)

    const finalState = createInitialState('battleship', stage)
    const boss = finalState.entities.get('ship.enemy.boss.dreadnought') as ShipEntity | undefined
    const enemies = [...finalState.entities.values()].filter(
      e => e.kind === 'ship' && (e as ShipEntity).team === 'enemy',
    ) as ShipEntity[]

    expect(finalState.flagshipGoal).toBeFalsy()
    expect(finalState.facilityGoal).toBeUndefined()
    expect(boss?.templateId).toBe('hull.enemy.boss.dreadnought')
    expect(boss?.weapons).toHaveLength(MAX_WEAPON_SLOTS)
    expect(enemies.length).toBeGreaterThan(1)
  })

  it('pairs each numbered sortie with one chart and one chapter', () => {
    expect(campaignStory).toHaveLength(STATIC_DATA.stages.length)
    expect(coasts.length * 2).toBe(campaignStory.length)
    STATIC_DATA.stages.forEach((stage, i) => {
      expect(stage.stage).toBe(i + 1)
      expect(campaignStory[i]!.victory).toBeTruthy()
      expect(stage.mapObstacles.filter(o => o.id.includes('.coast.'))).toHaveLength(coasts[i % coasts.length]!.shores.length)
    })
  })

  it.each(STATIC_DATA.stages)('keeps stage $stage patrols afloat and berths navigable', stage => {
    const state = createInitialState('battleship', stage.stage)
    const islands = state.mapObstacles
    const port = islands.find(o => o.port)!
    // Natural coast counts vary from one island to a whole archipelago.
    const shores = islands.filter(o => o.id.includes('.coast.'))
    expect(shores.length).toBeGreaterThan(0)
    for (const shore of shores) {
      expect(shore.points!.length).toBeGreaterThanOrEqual(3)
      expect(isOnLand(shore.x, shore.y, [shore])).toBe(true)
    }
    const ships: ShipEntity[] = []
    for (const e of state.entities.values()) {
      if (e.kind === 'building') expect(isOnLand(e.pos.x, e.pos.y, islands), e.id).toBe(e.templateId !== 'building.enemy.seabed')
      if (e.kind !== 'ship') continue
      expect(hullTouchesLand(e, e.pos.x, e.pos.y, islands), e.id).toBe(false)
      for (const other of ships) expect(shipContact(e, other), e.id + ' and ' + other.id).toBeUndefined()
      ships.push(e)
    }
    const player = state.entities.get('ship.player') as ShipEntity
    expect(player.pos).toMatchObject({ x: stage.deployment.x, y: stage.deployment.y })
    expect(player.angle).toBe(stage.deployment.angle)
    for (let d = 100; d <= 1000 * CHART_SCALE; d += 100) {
      const x = player.pos.x + Math.cos(player.angle) * d
      const y = player.pos.y + Math.sin(player.angle) * d
      expect(hullTouchesLand(player, x, y, islands), 'initial course').toBe(false)
    }
    // Berths run north regardless of the fleet's initial heading.
    const docking = { ...player, angle: -Math.PI / 2 }
    for (const dx of [-310, 310]) {
      expect(hullTouchesLand(docking, port.x + dx, port.y + 560, islands)).toBe(false)
    }
    expect(isOnLand(port.x, port.y + 430, islands)).toBe(true)
  })

  it('keeps the bends of Hirado Strait open to a battleship', () => {
    const state = createInitialState('battleship', 8)
    const player = state.entities.get('ship.player') as ShipEntity
    const route = [[7400, 10500], [7800, 9700], [8560, 8900], [8580, 8450],
      [8000, 7400], [8200, 6400]] as const
    for (let i = 1; i < route.length; i++) {
      const [x, y] = route[i - 1]!, [x2, y2] = route[i]!
      const ship = { ...player, angle: Math.atan2(y2 - y, x2 - x) }
      for (let j = 0; j <= 20; j++) {
        const { x: px, y: py } = chartPoint(STATIC_DATA.stages[7]!.origin, x + (x2 - x) * j / 20, y + (y2 - y) * j / 20)
        expect(hullTouchesLand(ship, px, py, state.mapObstacles), `at ${px},${py}`).toBe(false)
      }
    }
  })

  it('contrasts the ambush with the open-water engagement', () => {
    const ambush = createInitialState('destroyer', 5)
    const own = ambush.entities.get('ship.player') as ShipEntity
    const sides = new Set<number>()
    for (const e of ambush.entities.values()) {
      if (e.kind !== 'ship' || e.team !== 'enemy') continue
      if (Math.abs(e.pos.y - own.pos.y) < 800 * CHART_SCALE && Math.abs(e.pos.x - own.pos.x) < 3000 * CHART_SCALE) {
        sides.add(Math.sign(e.pos.x - own.pos.x))
      }
    }
    expect(sides).toEqual(new Set([-1, 1]))
    const sea = createInitialState('destroyer', 7)
    for (let x = 6000; x <= 11000; x += 100) {
      for (let y = 6000; y <= 11000; y += 100) {
        const point = chartPoint(STATIC_DATA.stages[6]!.origin, x, y)
        if (isOnLand(point.x, point.y, sea.mapObstacles)) throw new Error(`Blocked open water at chart point ${x},${y}`)
      }
    }
  })

  it('creates a dense debug map with many enemies and complex terrain', () => {
    const state = createDebugState()
    const enemies = [...state.entities.values()].filter(
      e => e.kind === 'ship' && (e as ShipEntity).team === 'enemy',
    ) as ShipEntity[]
    const buildings = [...state.entities.values()].filter(e => e.kind === 'building') as BuildingEntity[]

    expect(state.stageName).toBe('Debug Maze Fleet')
    expect(state.mapObstacles.length).toBeGreaterThanOrEqual(10)
    expect(enemies.length).toBeGreaterThanOrEqual(100)
    expect(enemies.some(e => e.templateId === 'hull.enemy.boss.dreadnought')).toBe(true)
    expect(Math.max(...enemies.map(e => e.pos.x))).toBeGreaterThan(12000)
    expect(WORLD_SIZE).toBeGreaterThan(10000)
    expect(buildings.length).toBeGreaterThanOrEqual(5)
  })

  it('hardens debug enemies for fleet battles', () => {
    const debugState = createDebugState()
    const normalState = createInitialState('battleship', 10)
    const debugDestroyer = [...debugState.entities.values()].find(
      e => e.kind === 'ship' && (e as ShipEntity).templateId === 'hull.enemy.destroyer.basic',
    ) as ShipEntity
    const normalDestroyer = [...normalState.entities.values()].find(
      e => e.kind === 'ship' && (e as ShipEntity).templateId === 'hull.enemy.destroyer.basic',
    ) as ShipEntity
    const debugBoss = debugState.entities.get('ship.debug.enemy.boss.dreadnought') as ShipEntity
    // Compare the exercise against a regular flagship, not stage 10's superweapon.
    const normalBoss = createInitialState('battleship', 21).entities.get('ship.enemy.boss.dreadnought') as ShipEntity

    expect(debugDestroyer.maxHp).toBe(normalDestroyer.maxHp * 4)
    expect(debugDestroyer.hp).toBe(debugDestroyer.maxHp)
    expect(debugBoss.maxHp).toBe(Math.round(normalBoss.maxHp * 2.5))
  })

  it('maxes debug player visibility and speed', () => {
    const debugState = createDebugState()
    const player = debugState.entities.get('ship.player') as ShipEntity

    expect(player.detectionRange).toBe(WORLD_SIZE * 2)
    expect(player.maxSpeed).toBe(20)
    expect(player.speed).toBe(20)
    expect(player.targetSpeed).toBe(20)
    expect(player.speedLevel).toBe('full')
  })
})
