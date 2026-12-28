import { describe, expect, it } from 'vitest'
import { createDebugState, createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { systemRatings } from '../../src/game/data/system-ratings'
import { withTurretGeometry } from '../../src/game/rendering/turret-geometry'
import { combatStep } from '../../src/game/simulation/combat'
import { TICKS_PER_SECOND as TPS } from '../../src/game/simulation/ticker'
import { createRngStreams } from '../../src/game/simulation/random'
import { CHAIN_TICKS, initialRush, prepareRush, RUSH_TICKS, scoreSalvo } from '../../src/game/simulation/rush'
import type { CombatState, ShipEntity } from '../../src/game/simulation/types'
import { stepWeaponCooldowns } from '../../src/game/simulation/weapons'

const order = { tick: 0, type: 'rush', actorId: 'ship.player' } as const
const player = (s: CombatState) => s.entities.get(order.actorId) as ShipEntity

describe('デバッグ速射', () => {
  it.each(['destroyer', 'cruiser', 'battleship'] as const)('accelerates only the debug player on %s', hull => {
    const debug = createDebugState(hull)
    // The debug battleship is a test hull, so compare the same mounts without the debug modifiers.
    const normal = createInitialState(hull, 1, undefined, player(debug).templateId)
    expect(player(debug).weapons.map(w => w.id)).toEqual(player(normal).weapons.map(w => w.id))
    if (hull === 'battleship') {
      expect(player(debug).weapons.slice(5).map(w => w.id)).toEqual([
        'weapon.secondary.research.laser', 'weapon.torpedo.mine.field', 'weapon.torpedo.mine.timer',
      ])
    }
    const rates = { gun: 4, secondary: 4, torpedo: 12, missile: 12, aa: 2 }
    for (const state of [debug, normal]) {
      for (const ship of state.entities.values()) {
        if (ship.kind === 'ship') ship.weapons.forEach(w => { w.cooldownTick = 20 })
      }
    }
    const next = stepWeaponCooldowns(debug)
    const regular = stepWeaponCooldowns(normal)
    const salvo = stepWeaponCooldowns({ ...debug, rush: { ...initialRush, until: 10 } })
    player(next).weapons.forEach((w, i) => {
      const rate = rates[w.type]
      const base = player(regular).weapons[i]!
      expect(base.cooldownTick).toBe(19)
      expect(w.cooldownTick).toBe(20 - rate)
      expect(w.ammo).toBe(base.ammo * rate)
      expect(w.maxAmmo).toBe(base.maxAmmo * rate)
      expect(player(salvo).weapons[i]!.cooldownTick).toBe(Math.max(0, 20 - rate * (w.type === 'aa' ? 1 : 3)))
    })
    for (const ship of next.entities.values()) {
      if (ship.kind === 'ship' && ship.team === 'enemy') {
        // Grade VII adds 12% to patrol reload speed. Only the player gets debug acceleration.
        const rate = ship.templateId === 'hull.enemy.boss.dreadnought' ? 1 : 1.12
        for (const w of ship.weapons) expect(w.cooldownTick).toBeCloseTo(20 - rate)
      }
    }
  })
})

describe('一斉射撃', () => {
  it('reserves on an empty radar and cancels without spending charge or resetting cooldowns', () => {
    const s = createInitialState('battleship', 1)
    s.detectedByPlayer.clear()
    const waiting = prepareRush(s, [order])
    expect(waiting.rush).toMatchObject({ armed: true, charge: 100 })
    expect(player(waiting)).toBe(player(s))
    expect(prepareRush(waiting, [order]).rush).toEqual(initialRush)
  })

  it('includes manual batteries without changing ammo, settings or AA reload speed', () => {
    const s = createInitialState('battleship', 1)
    const enemy = [...s.entities.values()].find(e => e.kind === 'ship' && e.team === 'enemy') as ShipEntity
    enemy.pos = { ...player(s).pos, x: player(s).pos.x + 500 }
    s.detectedByPlayer = new Set([enemy.id])
    s.radarLocks = new Map([[enemy.id, s.tick]])
    player(s).weapons = player(s).weapons.map(w => ({ ...w, cooldownTick: 12, autoFire: false }))
    const started = prepareRush(s, [order])
    expect(started.rush).toMatchObject({ until: RUSH_TICKS, charge: 0 })
    player(started).weapons.forEach((w, i) => {
      expect(w).toEqual({ ...player(s).weapons[i], cooldownTick: w.type === 'aa' ? 12 : 0 })
    })
    const next = stepWeaponCooldowns({ ...s, rush: started.rush })
    for (const w of player(next).weapons) expect(w.cooldownTick).toBe(w.type === 'aa' ? 11 : 9)
  })

  it('credits overlapping hits once, recharges and expires the chain at six seconds', () => {
    const s = createInitialState('battleship', 1)
    const enemy = [...s.entities.values()].find(e => e.kind === 'ship' && e.team === 'enemy') as ShipEntity
    const hit = { tick: 0, type: 'weapon.hit', sourceId: order.actorId, targetId: enemy.id } as const
    const after = { ...s, entities: new Map(s.entities), rush: { ...initialRush, charge: 70 }, eventLog: [hit, hit] }
    after.entities.set(enemy.id, { ...enemy, hp: 0, destroyed: true })
    const scored = scoreSalvo(s, after)
    expect(scored.rush).toMatchObject({ chain: 1, best: 1, score: 1000 + enemy.hp, charge: 100 })
    expect(scored.eventLog.slice(2).map(e => e.type)).toEqual(['rush.kill', 'rush.ready'])
    expect(prepareRush({ ...scored, tick: CHAIN_TICKS - 1 }, []).rush?.chain).toBe(1)
    expect(prepareRush({ ...scored, tick: CHAIN_TICKS }, []).rush).toMatchObject({ chain: 0, best: 1 })
    const active = { ...after, rush: { ...initialRush, until: 230, limit: 240, charge: 0, chain: 11 } }
    expect(scoreSalvo(s, active).rush).toMatchObject({ until: 240, charge: 0, score: 10000 + enemy.hp })
  })

  it('turns an opening order into a repeatable streak with real turret geometry', () => {
    function run() {
      let state = withTurretGeometry(createInitialState('battleship', 1))
      // Keep the opening wave inside the small-boat radar envelope.
      player(state).systems = systemRatings([{ partId: 'part.aux.radar.mk5' }])
      const rng = createRngStreams(1234)
      // Allow three 40-second reload cycles for the 46 cm battery.
      for (let i = 0; i < 120 * TPS && !state.extraction && state.missionResult === 'none'; i++) {
        state = combatStep(state, i === 0 ? [order] : [], rng, STATIC_DATA)
      }
      expect(state.extraction).toBeDefined()
      expect(state.missionResult).toBe('none')
      for (let i = 0; i < 120 * TPS && state.missionResult === 'none'; i++) {
        state = combatStep(state, [], rng, STATIC_DATA)
      }
      return state
    }
    const result = run()
    expect(result.missionResult).toBe('completed')
    expect(result.rush?.best).toBeGreaterThanOrEqual(5)
    expect(result.rush).toEqual(run().rush)
    expect(Object.keys(result.metrics.damageByWeapon).length).toBeGreaterThan(0)
    for (const [id, hits] of Object.entries(result.metrics.hitCountByWeapon)) {
      expect(result.metrics.shotCountByWeapon[id]).toBeGreaterThanOrEqual(hits)
    }
  }, 15000)
})
