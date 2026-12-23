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
    expect(player.weapons.find(w => w.type === 'gun')?.ammo).toBe(220 * 3 * 3)
    expect(player.weapons.find(w => w.type === 'gun')?.mounts).toHaveLength(3)
    expect(player.weapons.find(w => w.type === 'gun')?.name).toBe('12.7cm HE 連装砲')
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
    expect(cruiser.weapons).toHaveLength(6)
    expect(battleship.weapons).toHaveLength(MAX_WEAPON_SLOTS)
  })

  it('places stage one enemies for arcade-style combat', () => {
    const state = createInitialState()
    const enemies = [...state.entities.values()].filter(
      e => e.kind === 'ship' && (e as ShipEntity).team === 'enemy',
    ) as ShipEntity[]

    expect(state.stage).toBe(1)
    expect(state.maxStage).toBe(10)
    expect(enemies).toHaveLength(5)
    expect(enemies.every(e => e.pos.y >= 6000 && e.pos.y < 8200)).toBe(true)
  })

  it('places destructible buildings on the airfield and naval station', () => {
    const state = createInitialState()
    const buildings = [...state.entities.values()].filter(e => e.kind === 'building') as BuildingEntity[]

    expect(buildings).toHaveLength(20)
    expect(buildings.filter(b => b.templateId === 'building.port.tank')).toHaveLength(10)
    expect(buildings.filter(b => b.templateId === 'building.port.warehouse')).toHaveLength(8)
    expect(buildings.map(b => b.id)).toContain('building.stage1.airfield')
    expect(buildings.map(b => b.id)).toContain('building.stage1.command')
    expect(buildings.every(b => b.team === 'enemy')).toBe(true)
    expect(buildings.every(b => b.hp > 0 && !b.destroyed)).toBe(true)
  })

  it('keeps ship templates within the maximum weapon slot count', () => {
    for (const template of Object.values(STATIC_DATA.ships)) {
      expect(template.weapons.length).toBeLessThanOrEqual(MAX_WEAPON_SLOTS)
    }
  })

  it('gives every weapon a display name', () => {
    for (const template of Object.values(STATIC_DATA.ships)) {
      expect(template.weapons.every(w => typeof w.name === 'string' && w.name.length > 0)).toBe(true)
    }
  })

  it('starts with three base hulls and unlocks later designs as stages advance', () => {
    expect(getUnlockedHulls(1).map(h => h.templateId)).toEqual([
      'hull.destroyer.basic', 'hull.cruiser.player', 'hull.battleship.basic',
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
    expect(template.weapons).toHaveLength(MAX_WEAPON_SLOTS)
    expect(template.hp).toBe(1800)
    expect(catalog?.name).toBe('雪村')
    expect(catalog?.shipType).toBe('battleship')
    expect(catalog?.minStage).toBe(2)
  })

  it('creates ten stages and puts a boss in the final stage', () => {
    expect(STATIC_DATA.stages).toHaveLength(10)

    const finalState = createInitialState('battleship', 10)
    const boss = finalState.entities.get('ship.enemy.boss.dreadnought') as ShipEntity | undefined
    const enemies = [...finalState.entities.values()].filter(
      e => e.kind === 'ship' && (e as ShipEntity).team === 'enemy',
    ) as ShipEntity[]

    expect(finalState.stageName).toBe('Dreadnought Core')
    expect(boss?.templateId).toBe('hull.enemy.boss.dreadnought')
    expect(boss?.weapons).toHaveLength(MAX_WEAPON_SLOTS)
    expect(enemies.length).toBeGreaterThan(1)
  })

  it.each(STATIC_DATA.stages)('keeps stage $stage patrols afloat and berths navigable', stage => {
    const state = createInitialState('battleship', stage.stage)
    const islands = state.mapObstacles
    const port = islands.find(o => o.port)!
    expect(islands.length).toBeGreaterThanOrEqual(7)
    const ships: ShipEntity[] = []
    for (const e of state.entities.values()) {
      if (e.kind === 'building') expect(isOnLand(e.pos.x, e.pos.y, islands), e.id).toBe(true)
      if (e.kind !== 'ship') continue
      expect(hullTouchesLand(e, e.pos.x, e.pos.y, islands), e.id).toBe(false)
      for (const other of ships) expect(shipContact(e, other), e.id + ' and ' + other.id).toBeUndefined()
      ships.push(e)
    }
    const player = state.entities.get('ship.player') as ShipEntity
    for (const dx of [-310, 310]) {
      expect(hullTouchesLand(player, port.x + dx, port.y + 560, islands)).toBe(false)
    }
    expect(isOnLand(port.x, port.y + 430, islands)).toBe(true)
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
    const normalBoss = normalState.entities.get('ship.enemy.boss.dreadnought') as ShipEntity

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
