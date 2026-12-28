import { describe, expect, it } from 'vitest'
import { balanceEnemy } from '../../src/game/campaign/balance'
import { gradePatrol } from '../../src/game/data/enemy-classes'
import { HLG_PART_BY_ID } from '../../src/designer/hlg-parts'
import { hullEntry } from '../../src/game/simulation/laser-contact'
import { shipContactDimensions } from '../../src/game/simulation/ship-contact'
import { stepProjectiles } from '../../src/game/simulation/projectiles'
import { traceFor, WAVE_RADIUS, WAVE_BEAM_TICKS, WAVE_CANNON_ID, WAVE_CHARGE_TICKS, WAVE_PULSE_TICKS } from '../../src/game/data/extended-weapons'
import { createInitialState, makeShipFromTemplate, STATIC_DATA } from '../../src/game/data/masterdata'
import { systemRatings } from '../../src/game/data/system-ratings'
import { mountedWeapon } from '../../src/game/data/weapon-catalog'
import { WEAPON_SHOP } from '../../src/game/data/weapon-shop'
import { combatStep } from '../../src/game/simulation/combat'
import { initialControl } from '../../src/game/simulation/damage-control'
import { createRngStreams } from '../../src/game/simulation/random'
import { TICKS_PER_SECOND } from '../../src/game/simulation/ticker'
import type { CombatState, ShipEntity, Vec3 } from '../../src/game/simulation/types'
import { getWeaponConfig } from '../../src/game/simulation/weapon-strategies'
import { waveBeamRays, waveChargeMuzzles } from '../../src/game/simulation/weapons'

const point = (distance: number): Vec3 => ({ x: 5000 + distance, y: 5000, z: 0 })
const player = (s: CombatState) => s.entities.get('ship.player') as ShipEntity
const cannon = (s: CombatState) => player(s).weapons[0]!

function range(autoFire = false) {
  const wave = WEAPON_SHOP.find(w => w.id === WAVE_CANNON_ID)!
  const gun = mountedWeapon(wave, [{ x: 0, y: -.55, barrels: 1, mountHeight: 0 }], 0)
  const state = createInitialState('battleship', 1, [gun])
  const ship = player(state)
  ship.pos = point(0)
  ship.angle = ship.speed = ship.targetSpeed = 0
  ship.autoPilot = false
  ship.systems = systemRatings([{ partId: 'part.aux.radar' }])
  cannon(state).autoFire = autoFire
  state.mapObstacles = []
  state.entryPath = []
  state.entities = new Map([[ship.id, ship]])
  for (const distance of [3200, 1800]) {
    const enemy = makeShipFromTemplate({
      id: 'enemy.' + distance, templateId: 'hull.enemy.destroyer.basic', team: 'enemy', ...point(distance), angle: 0,
    })
    enemy.maxSpeed = enemy.targetSpeed = enemy.speed = 0
    enemy.hp = enemy.maxHp = 5000
    enemy.weapons = []
    state.entities.set(enemy.id, enemy)
  }
  const rng = createRngStreams(37)
  const step = (s: CombatState, target?: Vec3) => combatStep(s, target
    ? [{ type: 'fire.slot', tick: s.tick + 1, actorId: ship.id, target, value: 0 }] : [], rng, STATIC_DATA)
  const finish = (s: CombatState) => {
    for (let i = 0; i < WAVE_CHARGE_TICKS; i++) s = step(s)
    return s
  }
  return { state, step, finish, rng }
}

describe('wide energy contacts', () => {
  it('uses a rounded end cap at the hull corner', () => {
    const ship = range().state.entities.get('enemy.1800') as ShipEntity
    const { length, beam } = shipContactDimensions(ship)
    const end = { ...ship.pos, x: ship.pos.x - length / 2 - 3, y: ship.pos.y + beam / 2 + 4 }
    const start = { ...end, x: end.x - 20 }
    expect(hullEntry(ship, start, end, 5)).toBeCloseTo(1)
    expect(hullEntry(ship, start, end, 4.9)).toBe(Infinity)
  })

  it('damages a hull grazing the wave but skips a hull just beyond the edge', () => {
    const { state, step, finish } = range()
    for (const distance of [1800, 3200]) {
      const ship = state.entities.get('enemy.' + distance) as ShipEntity
      ship.pos.y += shipContactDimensions(ship).beam / 2 + WAVE_RADIUS + (distance === 1800 ? -1 : 1)
    }
    const fired = finish(step(state, point(1200)))
    expect(fired.eventLog.filter(e => e.type === 'weapon.hit').map(e => e.targetId)).toEqual(['enemy.1800'])
  })

  it.each(['beam.plasma', 'beam.force', 'gravity', 'photon', 'railgun', 'laser.band4'])(
    'stops %s at the first grazed hull even when the farther ship was inserted first', id => {
      const { state, rng } = range()
      const near = state.entities.get('enemy.1800') as ShipEntity
      near.pos.y += shipContactDimensions(near).beam / 2 + 6
      state.entities.set('shot', {
        kind: 'projectile', id: 'shot', ownerId: player(state).id, weaponType: 'gun', weaponId: 'weapon.gun.' + id,
        pos: point(500), vel: { x: 3300, y: 0, z: 0 }, damage: 200, initialLifetime: 2, lifetime: 2,
        maxHeight: 0, destroyed: false,
      })
      const result = stepProjectiles(state, rng.combat)
      expect(result.eventLog.filter(e => e.type === 'weapon.hit').map(e => e.targetId)).toEqual([near.id])
    })
})

describe('wave cannon', () => {
  it('sinks a full-health stage 59 battleship on the opening front even at minimum power', () => {
    const { state, step, finish, rng } = range()
    const ship = makeShipFromTemplate({
      id: 'enemy.1800', templateId: 'hull.enemy.battleship', team: 'enemy', ...point(1800), angle: 0,
    })
    const target = balanceEnemy(gradePatrol(ship, 59), 59, 0, 1)
    expect(target).toMatchObject({ hp: 868, maxHp: 868, armor: 64 })
    state.entities.set(target.id, { ...target, maxSpeed: 0, weapons: [] })
    rng.combat.nextFloat = min => min
    const fired = finish(step(state, point(1800)))
    expect(fired.entities.get(target.id)).toMatchObject({ hp: 0, destroyed: true })
    expect(fired.metrics.playerAmmoSpent).toBe(1)
    expect(fired.eventLog.some(e => e.type === 'weapon.hit' && e.targetId === 'enemy.3200')).toBe(true)
  })

  it('locks one click, then pierces both hulls beyond the click for six pulses on a single round', () => {
    const { state, step } = range()
    const target = point(1200)
    cannon(state).ammo = 1
    let s = step(state, target)
    const charge = { target, startedAt: 1, fireAt: 37 }
    for (let tick = 2; tick <= charge.fireAt; tick++) {
      expect(cannon(s).waveCharge).toEqual(charge)
      expect(s.metrics.playerAmmoSpent).toBe(0)
      expect(s.eventLog.some(e => e.weaponId === WAVE_CANNON_ID)).toBe(false)
      s = step(s, { ...target, y: 5500 })
    }
    const events = s.eventLog.filter(e => e.weaponId === WAVE_CANNON_ID)
    expect(events).toMatchObject([
      { type: 'weapon.fired', tick: 37, targetPosition: target, salvoCount: 1 },
      { type: 'weapon.hit', tick: 37, targetId: 'enemy.1800', launchPosition: events[0]?.position },
      { type: 'weapon.hit', tick: 37, targetId: 'enemy.3200', launchPosition: events[0]?.position },
    ])
    expect(s.eventLog).toContainEqual(expect.objectContaining({ type: 'damage.taken', targetId: 'enemy.1800' }))
    expect(events[1]!.position!.x).toBeLessThan(point(1800).x)
    expect(events[1]!.damage!).toBeGreaterThanOrEqual(2754)
    expect(events[1]!.damage!).toBeLessThanOrEqual(3726)
    expect(cannon(s).waveCharge).toBeUndefined()
    expect(cannon(s).waveBeam).toMatchObject({ startedAt: 37, endsAt: 73 })
    expect(cannon(s).ammo).toBe(cannon(state).ammo - 1)
    expect(cannon(s).cooldownTick).toBe(30 * TICKS_PER_SECOND - 1)
    expect(s.metrics.playerAmmoSpent).toBe(1)
    expect(s.metrics.hitCountByWeapon[WAVE_CANNON_ID]).toBe(1)
    const config = getWeaponConfig(WAVE_CANNON_ID, 'gun')
    expect(traceFor(WAVE_CANNON_ID)).toBe('beam')
    expect(config.lifetime).toBe(1)
    expect((config.damageMin + config.damageMax) / 2).toBe(HLG_PART_BY_ID['part.weapon.' + WAVE_CANNON_ID]!.firepower)
    for (let i = 1; i <= WAVE_BEAM_TICKS; i++) {
      s = step(s, { ...target, y: 5500 })
      const pulse = i < WAVE_BEAM_TICKS && i % WAVE_PULSE_TICKS === 0
      const hits = s.eventLog.filter(e => e.weaponId === WAVE_CANNON_ID)
      expect(hits.map(e => e.targetId)).toEqual(pulse ? ['enemy.1800', 'enemy.3200'] : [])
      expect(cannon(s).waveCharge).toBeUndefined()
    }
    expect(cannon(s).waveBeam).toBeUndefined()
    expect(cannon(s).cooldownTick).toBe(30 * TICKS_PER_SECOND - 1 - WAVE_BEAM_TICKS)
    expect(s.metrics.playerAmmoSpent).toBe(1)
    expect(s.metrics.hitCountByWeapon[WAVE_CANNON_ID]).toBe(1)
    expect(s.metrics.shotCountByWeapon[WAVE_CANNON_ID]).toBe(1)
    const damage = ['enemy.1800', 'enemy.3200'].map(id => 5000 - (s.entities.get(id) as ShipEntity).hp)
    const armor = (state.entities.get('enemy.1800') as ShipEntity).armor
    expect(damage[0]).toBeCloseTo(events[1]!.damage! * 4 / 3 * 100 / (100 + armor))
    expect(damage[1]).toBeCloseTo(damage[0]!)
    expect(s.metrics.damageByWeapon[WAVE_CANNON_ID]).toBeCloseTo(damage[0]! + damage[1]!)
  })

  it('charges and releases automatically with the same seeded result as a replay', () => {
    const run = () => {
      const { state, step, finish } = range(true)
      const charging = step(state)
      expect(cannon(charging).waveCharge).toBeDefined()
      const s = finish(charging)
      expect(s.metrics.hitCountByWeapon[WAVE_CANNON_ID]).toBe(1)
      return s.eventLog
    }
    expect(run()).toEqual(run())
  })

  it('pierces the near ship, a facility on an island and the far ship on every pulse', () => {
    const { state, step, finish } = range()
    state.mapObstacles.push({ id: 'island', x: 7500, y: 5000, rx: 170, ry: 250 })
    state.entities.set('tower', { id: 'tower', kind: 'building', templateId: 'building.radar.west', team: 'enemy',
      radius: 60, pos: point(2500), hp: 5000, maxHp: 5000, destroyed: false })
    let s = finish(step(state, point(2500)))
    const ray = waveBeamRays(player(s), 0)[0]!
    expect(ray.end.x - ray.start.x).toBeCloseTo(getWeaponConfig(WAVE_CANNON_ID, 'gun').maxRange)
    for (let i = 0; i < WAVE_BEAM_TICKS; i += WAVE_PULSE_TICKS) {
      const hits = s.eventLog.filter(e => e.type === 'weapon.hit' && e.weaponId === WAVE_CANNON_ID)
      expect(hits.map(e => e.targetId)).toEqual(['enemy.1800', 'tower', 'enemy.3200'])
      for (let j = 0; j < WAVE_PULSE_TICKS; j++) s = step(s)
    }
    expect(s.metrics.hitCountByWeapon[WAVE_CANNON_ID]).toBe(1)
    expect(s.metrics.playerAmmoSpent).toBe(1)
  })

  it('rejects a short aim that would send the extended ray across the opposite side of the ship', () => {
    const { state, step } = range()
    const weapon = cannon(state)
    weapon.mounts = undefined
    weapon.mount = { x: .22, y: -.55 }
    const s = step(state, point(2400))
    expect(cannon(s).waveCharge).toBeUndefined()
    expect(cannon(s).ammo).toBe(weapon.ammo)
    expect(cannon(step(state, { ...point(2400), y: 5400 })).waveCharge).toBeDefined()
  })

  it('can acquire a detected target across an island automatically', () => {
    const { state, step, finish } = range(true)
    state.mapObstacles.push({ id: 'island', x: 6000, y: 5000, rx: 100, ry: 150 })
    const s = finish(step(state))
    expect(s.eventLog.filter(e => e.type === 'weapon.hit' && e.weaponId === WAVE_CANNON_ID)
      .map(e => e.targetId)).toEqual(['enemy.1800', 'enemy.3200'])
  })

  it('credits a late contact only once and includes facility damage without changing earlier frames', () => {
    const { state, step, finish } = range()
    const begin = finish(step(state, { ...point(2000), y: 5400 }))
    const original = cannon(begin).waveBeam!.emitters[0]!
    expect(original.hit).toBeUndefined()
    expect(begin.metrics.hitCountByWeapon[WAVE_CANNON_ID]).toBeUndefined()
    const { start } = waveBeamRays(player(begin), 0)[0]!
    const { x, y } = original.direction
    const tower = { id: 'tower', kind: 'building', templateId: 'building.radar.west', team: 'enemy',
      radius: 60, pos: { x: start.x + x * 900, y: start.y + y * 900, z: 0 }, hp: 5000, maxHp: 5000, destroyed: false } as const
    begin.entities.set(tower.id, tower)
    let s = begin
    for (let i = 0; i < 2 * WAVE_PULSE_TICKS; i++) s = step(s)
    expect(original.hit).toBeUndefined()
    expect(cannon(s).waveBeam!.emitters[0]!.hit).toBe(true)
    expect(s.metrics.hitCountByWeapon[WAVE_CANNON_ID]).toBe(1)
    expect(s.metrics.damageByWeapon[WAVE_CANNON_ID]).toBeCloseTo(original.pulseDamage * 2)
  })

  it('rechecks current enemy positions, leaving allies unharmed and crediting each kill once', () => {
    const { state, step, finish } = range()
    const near = state.entities.get('enemy.1800') as ShipEntity
    const far = state.entities.get('enemy.3200') as ShipEntity
    far.hp = 1
    const ally: ShipEntity = { ...near, id: 'ally', pos: point(900), team: 'player' }
    state.entities.set(ally.id, ally)
    let s = finish(step(state, point(1200)))
    expect(s.metrics.enemiesDestroyed).toBe(1)
    expect((s.entities.get(ally.id) as ShipEntity).hp).toBe(ally.hp)
    const survivor = s.entities.get(near.id) as ShipEntity
    const firstDamage = s.metrics.damageByWeapon[WAVE_CANNON_ID]!
    expect(firstDamage).toBeCloseTo(near.hp - survivor.hp + 1)
    s.entities.set(near.id, { ...survivor, pos: { ...survivor.pos, y: 5600 } })
    for (let i = 0; i < WAVE_PULSE_TICKS; i++) s = step(s)
    expect(s.metrics.damageByWeapon[WAVE_CANNON_ID]).toBe(firstDamage)
    s.entities.set(near.id, survivor)
    for (let i = 0; i < WAVE_PULSE_TICKS; i++) s = step(s)
    expect(s.metrics.damageByWeapon[WAVE_CANNON_ID]).toBeGreaterThan(firstDamage)
    expect(s.metrics.hitCountByWeapon[WAVE_CANNON_ID]).toBe(1)
    expect(s.metrics.enemiesDestroyed).toBe(1)
  })

  it.each(['jam', 'sunk', 'disable'])('stops an active beam on %s without refunding the shot', reason => {
    const { state, step, finish } = range()
    const s = finish(step(state, point(4000)))
    const ship = player(s)
    if (reason === 'jam') ship.damageControl = { ...initialControl(), jam: 5 }
    if (reason === 'sunk') ship.destroyed = true
    if (reason === 'disable') ship.damageControl = { ...initialControl(), guns: { '0:0': 10 } }
    const stopped = step(s)
    expect(cannon(stopped).waveBeam).toBeUndefined()
    expect(cannon(stopped).ammo).toBe(cannon(state).ammo - 1)
    expect(finish(stopped).metrics.damageByWeapon[WAVE_CANNON_ID]).toBe(s.metrics.damageByWeapon[WAVE_CANNON_ID])
  })

  it.each(['jam', 'disable', 'sunk', 'turn', 'blocked', 'empty'])('cancels without firing after %s', interruption => {
    const { state, step, finish } = range()
    const s = step(state, point(4000))
    const ship = player(s)
    expect(waveChargeMuzzles(ship, 0)).toHaveLength(1)
    if (interruption === 'jam') ship.damageControl = { ...initialControl(), jam: 5 }
    if (interruption === 'disable') ship.damageControl = { ...initialControl(), guns: { '0:0': 10 } }
    if (interruption === 'sunk') ship.destroyed = true
    if (interruption === 'turn') ship.angle = Math.PI
    if (interruption === 'blocked') ship.weapons.push({
      ...cannon(s), waveCharge: undefined, mount: { x: 0, y: -.8 }, mounts: undefined,
    })
    if (interruption === 'empty') cannon(s).ammo = 0
    const cancelled = step(s)
    expect(cannon(cancelled).waveCharge).toBeUndefined()
    expect(waveChargeMuzzles(player(cancelled), 0)).toEqual([])
    expect(finish(cancelled).metrics.playerAmmoSpent).toBe(0)
  })
})
