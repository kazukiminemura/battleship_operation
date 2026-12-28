import { describe, expect, it } from 'vitest'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { combatStep } from '../../src/game/simulation/combat'
import { availableSpeed, damageStatus, repairMode, smokeStatus, stepDamageControl } from '../../src/game/simulation/damage-control'
import { enemyCanDetectPlayer } from '../../src/game/simulation/detection'
import { stepMovement } from '../../src/game/simulation/movement'
import { stepProjectiles } from '../../src/game/simulation/projectiles'
import { createRngStreams } from '../../src/game/simulation/random'
import { shipImpact } from '../../src/game/simulation/ship-impact'
import { TICKS_PER_SECOND as second } from '../../src/game/simulation/ticker'
import type { CombatState, ProjectileEntity, ShipEntity } from '../../src/game/simulation/types'
import { fireWeaponAtSlot } from '../../src/game/simulation/weapons'

const player = (s: CombatState) => s.entities.get('ship.player') as ShipEntity
const enemy = (s: CombatState) => s.entities.get('ship.enemy.boat.01') as ShipEntity
const shot = (ship: ShipEntity, weaponId = 'weapon.gun.406mm.l60'): ProjectileEntity => ({
  kind: 'projectile', id: 'test', pos: { ...ship.pos }, vel: { x: -10, y: 0, z: 0 },
  ownerId: 'ship.enemy.boat.01', weaponType: 'gun', weaponId,
  damage: 125, lifetime: 1, initialLifetime: 1, maxHeight: 0, destroyed: false,
})

describe('ship systems', () => {
  const concentrated = { weapons: [], structures: [], concentratedArmor: true }

  it.each([
    [0, 50, 0, '艦首', 75],
    [0, -50, 0, '艦尾', 75],
    [0, 49, -20, '左舷', 50],
    [0, -49, 20, '右舷', 50],
    [Math.PI / 2, 0, 80, '艦首', 75],
    [Math.PI / 2, -80, 0, '右舷', 50],
  ] as const)('applies concentrated armour at heading %f and offset (%i, %i) on %s', (angle, dx, dy, zone, loss) => {
    const ship = { ...player(createInitialState('battleship')), angle, armor: 100, designLayout: concentrated }
    const hit = { ...shot(ship, 'weapon.gun.127mm.twin'), damage: 100,
      pos: { ...ship.pos, x: ship.pos.x + dx, y: ship.pos.y + dy }, vel: { x: 0, y: 0, z: 0 } }
    const result = shipImpact(ship, hit, 100)
    expect(result.hp).toBe(ship.hp - loss)
    expect(result.directHits).toEqual({ [zone]: loss })
    expect(result.armor).toBe(100)
    expect(shipImpact({ ...ship, designLayout: { ...concentrated, concentratedArmor: false } }, hit, 100).hp).toBe(ship.hp - 50)
    expect(shipImpact({ ...ship, designLayout: undefined }, hit, 100).hp).toBe(ship.hp - 50)
  })

  it('applies end protection after penetration and before the barrier', () => {
    const ship = { ...player(createInitialState('battleship')), angle: 0, armor: 100, barrier: 20, designLayout: concentrated }
    const shell = { ...shot(ship), pos: { ...ship.pos, x: ship.pos.x + 15 } }
    const hit = shipImpact(ship, shell, 24)
    expect(hit.hp).toBeCloseTo(ship.hp - (shell.damage * (1 - .5 * 55 / 155) - 20))
    expect(hit.barrier).toBe(0)
  })

  it('penetrates armour with heavy guns, favours light guns against fast unarmoured ships', () => {
    const ship = player(createInitialState('battleship'))
    const heavy = shot(ship), light = shot(ship, 'weapon.gun.127mm.twin')
    expect(shipImpact(ship, heavy, 24).hp).toBeLessThan(shipImpact(ship, light, 24).hp)
    const fast = { ...ship, armor: 0, maxSpeed: 6 }
    expect(shipImpact(fast, light, 24).hp).toBeLessThan(shipImpact(fast, heavy, 24).hp)
  })

  it('disables only the exposed mount, with repeated hits igniting its magazine', () => {
    const state = createInitialState('battleship')
    const ship = player(state)
    ship.angle = 0
    const weapon = ship.weapons[0]!
    ship.weapons = [{ ...weapon, type: 'gun', barrels: 1, mounts: [-.5, .5].map(y => ({
      mount: { x: 0, y }, firingArc: { center: 0, width: Math.PI * 2 }, barrels: 1,
    })) }]
    const shell = shot(ship)
    const hit = shipImpact(ship, shell, 24)
    expect(hit.damageControl?.guns).toEqual({ '0:0': 10 * second })
    expect(ship.damageControl).toBeUndefined()
    const again = shipImpact(hit, shell, 24)
    expect(damageStatus(again)).toContain('誘爆')
    expect(hit.hp - again.hp).toBeGreaterThan(ship.hp - hit.hp)
    state.entities.set(ship.id, hit)
    const fired = fireWeaponAtSlot(state, ship.id, 0, { ...ship.pos, y: ship.pos.y + 300 }, createRngStreams(1).combat)
    expect(fired.eventLog[0]?.salvoCount).toBe(1)
    const repair = { type: 'repair', actorId: ship.id, tick: 1 } as const
    let next = state
    // Two ticks selecting firefighting and pumping, then 75 ticks of focused repair.
    for (let i = 0; i < 77; i++) next = stepDamageControl(next, i < 3 ? [repair] : [])
    expect(repairMode(player(next))).toBe('修理')
    expect(damageStatus(player(next))).toBe('')
  })

  it('uses actual engine placement and restores ordered speed after repairs', () => {
    const state = createInitialState('battleship')
    const ship = player(state)
    ship.angle = 0
    ship.speed = ship.targetSpeed = ship.maxSpeed
    ship.designLayout = { weapons: [], structures: [{
      instanceId: 'engine', partId: 'test', name: 'engine', category: 'turbine',
      mount: { x: 0, y: -.5 }, rotation: 0, footprint: { length: 1, beam: 1 }, internal: true,
    }] }
    const hit = shipImpact(ship, shot(ship), 24)
    state.entities.set(ship.id, hit)
    expect(player(stepMovement(state)).speed).toBeLessThan(ship.speed)
    ship.designLayout.structures[0]!.mount.y = .5
    expect(availableSpeed(shipImpact(ship, shot(ship), 24))).toBe(ship.maxSpeed)
    let next = state
    for (let i = 0; i < 6 * second; i++) next = stepDamageControl(next, [])
    expect(availableSpeed(player(next))).toBe(ship.maxSpeed)
    expect(player(next).targetSpeed).toBe(ship.targetSpeed)
  })

  it('prioritizes firefighting and records a single death from flooding', () => {
    const state = createInitialState()
    const ship = player(state)
    const burning = shipImpact(ship, { ...shot(ship, 'weapon.secondary.flame'), weaponType: 'secondary' }, 24)
    const flooded = shipImpact(burning, { ...shot(ship), weaponType: 'torpedo', weaponId: 'torpedo' }, 30)
    state.entities.set(ship.id, flooded)
    let next = state
    for (let i = 0; i < 3 * second; i++) {
      next = stepDamageControl(next, i === 0 ? [{ type: 'repair', actorId: ship.id, tick: 1 }] : [])
    }
    expect(damageStatus(player(next))).toContain('浸水')
    expect(damageStatus(player(next))).not.toContain('火災')
    next.entities.set(ship.id, { ...player(next), hp: 1 })
    const result = combatStep({ ...next, tick: second - 1 }, [], createRngStreams(1), STATIC_DATA)
    expect(result.missionResult).toBe('failed')
    expect(result.metrics.playerDamageTaken).toBe(1)
    expect(result.eventLog.filter(e => e.type === 'entity.destroyed' && e.targetId === ship.id)).toHaveLength(1)
  })

  it('screens close escorts, preserves short-range sight and enforces cooldown', () => {
    const state = createInitialState()
    const ship = player(state)
    const escort = { ...ship, id: 'escort', pos: { ...ship.pos, x: ship.pos.x + 150 } }
    state.entities.set(escort.id, escort)
    const smoke = { type: 'smoke', actorId: ship.id, tick: 1 } as const
    let next = combatStep(state, [smoke], createRngStreams(1), STATIC_DATA)
    expect(smokeStatus(player(next))).toBe('煙幕中')
    expect(enemyCanDetectPlayer(enemy(next), next.entities.get(escort.id) as ShipEntity)).toBe(false)
    expect(enemyCanDetectPlayer({ ...enemy(next), pos: ship.pos }, player(next))).toBe(true)
    for (let i = 0; i < second * 6; i++) next = stepDamageControl(next, [smoke])
    expect(smokeStatus(player(next))).toBe('再装填24秒')
    expect(enemyCanDetectPlayer(enemy(next), player(next))).toBe(true)
    for (let i = 0; i < second * 24 - 1; i++) next = stepDamageControl(next, [smoke])
    expect(player(next).damageControl?.cooldown).toBe(1)
    const redeployed = stepDamageControl(next, [smoke])
    expect(smokeStatus(player(redeployed))).toBe('煙幕中')
    expect((redeployed.entities.get(escort.id) as ShipEntity).damageControl?.smoke).toBe(6 * second)
  })

  it('blocks firing during radio interference then resists immediate re-jamming', () => {
    let state = createInitialState()
    const ship = player(state)
    const signal = { ...shot(ship, 'weapon.secondary.signal'), weaponType: 'secondary' } as const
    state.entities.set(ship.id, shipImpact(ship, signal, 24))
    expect(fireWeaponAtSlot(state, ship.id, 0, enemy(state).pos, createRngStreams(1).combat)).toBe(state)
    for (let i = 0; i < 2 * second; i++) state = stepDamageControl(state, [])
    expect(shipImpact(player(state), signal, 24).damageControl?.jam).toBe(0)
  })

  it('holds a mine at its destination until contact or expiry', () => {
    const state = createInitialState()
    const target = { ...enemy(state), hp: 800, maxHp: 800 }
    const mine = { ...shot(target, 'weapon.torpedo.mine.contact'), weaponType: 'torpedo', ownerId: 'ship.player',
      pos: { ...target.pos, x: target.pos.x + 120 } } as const
    state.mapObstacles = []
    state.entities = new Map([[target.id, target], [player(state).id, player(state)]])
    state.entities.set(mine.id, mine)
    const rng = createRngStreams(1).combat
    const armed = stepProjectiles(state, rng)
    const anchored = armed.entities.get(mine.id) as ProjectileEntity
    expect(anchored.vel.x).toBe(0)
    expect(anchored.lifetime).toBe(20 * second)
    const expiry = new Map(armed.entities)
    expiry.set(mine.id, { ...anchored, lifetime: 1 })
    expect(stepProjectiles({ ...armed, entities: expiry }, rng).entities.get(mine.id)).toMatchObject({ destroyed: true })
    armed.entities.set(target.id, { ...target, pos: { ...anchored.pos } })
    const hit = stepProjectiles(armed, rng)
    expect(enemy(hit).hp).toBeLessThan(target.hp)
    expect(damageStatus(enemy(hit))).toContain('浸水')
  })
})
