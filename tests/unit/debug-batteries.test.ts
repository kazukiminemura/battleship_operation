import { describe, expect, it } from 'vitest'
import { createDebugState, STATIC_DATA } from '../../src/game/data/masterdata'
import { collectWaveBeams } from '../../src/game/rendering/wave-cannon-art'
import { withTurretGeometry } from '../../src/game/rendering/turret-geometry'
import { ballisticProfile } from '../../src/game/simulation/gun-profiles'
import { TEST_SHIP_ID } from '../../src/game/data/debug-batteries'
import { HAYATE_ID } from '../../src/game/data/hayate'
import { WAVE_CHARGE_TICKS } from '../../src/game/data/extended-weapons'
import { selectedWeapon } from '../../src/game/simulation/player-commands'
import { worldUnitsPerMetre } from '../../src/game/data/ship-dimensions'
import { shipContactDimensions } from '../../src/game/simulation/ship-contact'
import { combatStep } from '../../src/game/simulation/combat'
import { stepProjectiles } from '../../src/game/simulation/projectiles'
import { createRngStreams } from '../../src/game/simulation/random'
import type { ShipEntity } from '../../src/game/simulation/types'
import { fireWeaponAtSlot, waveBeamRays, waveChargeMuzzles } from '../../src/game/simulation/weapons'

function rangeTest(slot: number, distance: number, targets: number[]) {
  const state = createDebugState()
  const ship = state.entities.get('ship.player') as ShipEntity
  const enemy = [...state.entities.values()].find(e => e.kind === 'ship' && e.team === 'enemy') as ShipEntity
  state.entities = new Map([[ship.id, ship]])
  const point = (range: number) => ({ ...ship.pos, y: ship.pos.y - range })
  targets.forEach((range, i) => {
    const id = 'enemy.' + i
    state.entities.set(id, { ...enemy, id, hp: 10000, maxHp: 10000, pos: point(range) })
  })
  const rng = createRngStreams(12).combat
  const fired = fireWeaponAtSlot(state, ship.id, slot, point(distance), rng)
  const step = (s: typeof state) => stepProjectiles({ ...s, eventLog: [] }, rng)
  return { fired, step, point }
}

describe('debug battleship batteries', () => {
  it('keeps the original six keys and adds manual bow and stern minelayers', () => {
    const ship = createDebugState().entities.get('ship.player') as ShipEntity
    expect(ship.templateId).toBe(TEST_SHIP_ID)
    const units = worldUnitsPerMetre('battleship')
    expect(shipContactDimensions(ship).length).toBeCloseTo(380 * units)
    expect(shipContactDimensions(ship).beam).toBeCloseTo(58 * units)
    expect(ship.weapons.map(w => w.id)).toEqual([
      'weapon.gun.railgun', 'weapon.gun.laser', 'weapon.gun.500mm.debug',
      'weapon.torpedo.533mm.basic', 'weapon.aa.20mm.dd', 'weapon.secondary.research.laser',
      'weapon.torpedo.mine.field', 'weapon.torpedo.mine.timer',
    ])
    expect(ship.weapons[6]).toMatchObject({ autoFire: false, barrels: 3, firingArc: { center: 0 } })
    expect(ship.weapons[7]).toMatchObject({ autoFire: false, barrels: 1, firingArc: { center: Math.PI } })
  })

  it('stops to charge key 1, then holds the beam bearing underway and restocks the next exercise', () => {
    const exercise = () => createDebugState('battleship', undefined, 2, true)
    const state = withTurretGeometry(exercise())
    const ship = state.entities.get('ship.player') as ShipEntity
    const gun = selectedWeapon(state, 0)!
    expect(gun).toMatchObject({
      id: 'weapon.gun.wave', name: '波動砲', type: 'gun', barrels: 1, autoFire: false,
      ammo: 144, maxAmmo: 144, reloadRate: 4, mounts: [{ barrels: 1 }],
    })
    const target = { ...ship.pos, x: ship.pos.x + 350, y: ship.pos.y - 2600 }
    const rng = createRngStreams(5)
    let charging = combatStep(state, [{ actorId: ship.id, tick: 1, type: 'fire.slot', value: 0, target }], rng, STATIC_DATA)
    const muzzle = waveChargeMuzzles(charging.entities.get(ship.id) as ShipEntity, 0)[0]!
    expect(muzzle.z).toBeGreaterThan(0)
    const tip = waveChargeMuzzles(charging.entities.get(ship.id) as ShipEntity, 0, true)[0]!
    expect(tip.y).toBeLessThan(muzzle.y)
    expect(selectedWeapon(charging, 0)?.ammo).toBe(gun.maxAmmo)
    // The hull stays still through ignition, then the beam follows the moving muzzle.
    for (let i = 1; i < WAVE_CHARGE_TICKS; i++) charging = combatStep(charging, [], rng, STATIC_DATA)
    const fired = combatStep(charging, [], rng, STATIC_DATA)
    const event = fired.eventLog.find(e => e.type === 'weapon.fired' && e.weaponId === gun.id)
    expect(event).toMatchObject({ salvoCount: 1, targetPosition: target })
    expect(event?.position).toEqual(event?.bores?.[0]?.origin)
    expect(event!.position).toEqual(muzzle)
    const [rendered] = collectWaveBeams([fired.entities.get(ship.id) as ShipEntity], fired.tick)
    expect(rendered!.start).toEqual(event!.bores![0]!.visualOrigins![0])
    expect(rendered!.start).not.toEqual(muzzle)
    const beam = selectedWeapon(fired, 0)!.waveBeam!
    expect(beam.aimDistance).toBeCloseTo(Math.hypot(target.x - muzzle.x, target.y - muzzle.y))
    const moving = combatStep(fired, [], rng, STATIC_DATA)
    const ray = waveBeamRays(moving.entities.get(ship.id) as ShipEntity, 0)[0]!
    expect(ray.start.y).toBeLessThan(muzzle.y)
    const { x, y } = beam.emitters[0]!.direction
    expect((ray.end.x - ray.start.x) * y - (ray.end.y - ray.start.y) * x).toBeCloseTo(0)
    expect(selectedWeapon(fired, 0)?.ammo).toBe(gun.maxAmmo - 1)
    expect(selectedWeapon(exercise(), 0)?.ammo).toBe(gun.maxAmmo)

    const standard = createDebugState('battleship', undefined, 2).entities.get(ship.id) as ShipEntity
    expect(standard.weapons[0]?.id).toBe('weapon.gun.railgun')
    expect(ship.weapons.slice(1)).toEqual(standard.weapons.slice(1))
  })

  it('keeps Hayate’s fixed weapons when the wave option is set', () => {
    const state = createDebugState('destroyer', HAYATE_ID, 2, true)
    expect(selectedWeapon(state, 0)?.id).toBe('weapon.gun.hayate.forward')
  })

  it.each([-1000, 1000])('trains the slot 6 rapid laser and fires repeatedly to either side (x offset %i)', x => {
    let state = createDebugState()
    const ship = state.entities.get('ship.player') as ShipEntity
    ship.speed = ship.targetSpeed = 0
    ship.autoPilot = false
    for (const weapon of ship.weapons) weapon.autoFire = false
    state.entities = new Map([[ship.id, ship]])
    state.mapObstacles = []
    state = withTurretGeometry(state)
    expect((state.entities.get(ship.id) as ShipEntity).traverse?.mounts.some(m => m.slot === 5)).toBe(true)
    const target = { ...ship.pos, x: ship.pos.x + x }
    const rng = createRngStreams(5)
    let shots = 0
    for (let tick = 1; tick <= 30; tick++) {
      state = combatStep(state, [{ actorId: ship.id, tick, type: 'fire.slot', value: 5, target }], rng, STATIC_DATA)
      shots += state.eventLog.filter(e => e.type === 'weapon.fired' && e.weaponId === 'weapon.secondary.research.laser').length
    }
    expect(shots).toBeGreaterThanOrEqual(3)
  })

  it('fires three 50 cm shells from the stern turret in slot 3 and blocks bow shots', () => {
    const state = withTurretGeometry(createDebugState())
    const ship = state.entities.get('ship.player') as ShipEntity
    const gun = ship.weapons[2]!
    expect(gun.name).toBe('50cm三連装砲')
    expect(ballisticProfile(gun.id)).toMatchObject({ caliber: 500, barrelLength: 45 })
    const shoot = (distance: number) => fireWeaponAtSlot(state, ship.id, 2,
      { ...ship.pos, y: ship.pos.y + distance }, createRngStreams(12).combat)
    expect(shoot(-1000).eventLog).toHaveLength(0)
    // The centreline passes through the stern aviation gear. Swing clear
    // of it to check all three tubes on the same aft battery.
    expect(shoot(1000)).toBe(state)
    const result = fireWeaponAtSlot(state, ship.id, 2,
      { ...ship.pos, x: ship.pos.x + 300, y: ship.pos.y + 1000 }, createRngStreams(12).combat)
    const rounds = [...result.entities.values()].filter(e => e.kind === 'projectile')
    expect(rounds).toHaveLength(3)
    expect(new Set(rounds.map(p => p.launchPos?.x)).size).toBe(3)
    expect(rounds.every(p => p.weaponId === gun.id && p.damage >= 136 && p.damage <= 184)).toBe(true)
    const after = result.entities.get(ship.id) as ShipEntity
    expect(after.weapons[2]!.ammo).toBe(gun.ammo - 3)
  })

  it('resolves a laser pulse in one tick and stops at the first ship, independent of insertion order', () => {
    const { fired, step, point } = rangeTest(1, 3000, [2300, 1050])
    const result = step(fired)
    const near = fired.entities.get('enemy.1') as ShipEntity
    const entryY = point(1050).y + shipContactDimensions(near).length / 2
    const hits = result.eventLog.filter(e => e.type === 'weapon.hit')
    expect(hits).toHaveLength(3)
    for (const hit of hits) {
      expect(hit).toMatchObject({ targetId: 'enemy.1', weaponId: 'weapon.gun.laser' })
      expect(hit.launchPosition).toBeDefined()
      expect(hit.position!.y).toBeCloseTo(entryY, 1)
    }
    expect(step(result).eventLog).toEqual([])
  })

  it.each([0, 1])('stops at the selected endpoint and caps distant shots at maximum range (slot %i)', slot => {
    const { fired, step, point } = rangeTest(slot, 750, [1200])
    let result = step(fired)
    for (let i = 0; i < 4 && !result.eventLog.length; i++) result = step(result)
    expect(result.eventLog).toHaveLength(3)
    expect(result.eventLog[0]).toMatchObject({ type: 'weapon.missed', position: point(750) })
    const event = rangeTest(slot, 95000, []).fired.eventLog[0]!
    expect(event.type).toBe('weapon.fired')
    expect(Math.hypot(event.targetPosition!.x - event.position!.x, event.targetPosition!.y - event.position!.y))
      .toBeCloseTo(slot === 0 ? 92600 : 4000)
  })

  it('hits a bow inside the laser segment even when the ship centre is beyond the endpoint', () => {
    const { fired, step } = rangeTest(1, 750, [840])
    expect(step(fired).eventLog.filter(e => e.type === 'weapon.hit' && e.targetId === 'enemy.0')).toHaveLength(3)
  })

  it('blocks a laser at the first enemy facility and skips friendly ships', () => {
    const { fired, step, point } = rangeTest(1, 2500, [1700, 550])
    const friendly = fired.entities.get('enemy.1') as ShipEntity
    friendly.team = 'player'
    fired.entities.set('tower', { id: 'tower', kind: 'building', templateId: 'building.radar.west', team: 'enemy',
      radius: 60, pos: point(900), hp: 9000, maxHp: 9000, destroyed: false })
    const hits = step(fired).eventLog.filter(e => e.type === 'weapon.hit')
    expect(hits.map(e => e.targetId)).toEqual(['tower', 'tower', 'tower'])
    const center = point(900)
    for (const hit of hits) {
      const { x, y } = hit.position!
      expect(y).toBeGreaterThan(center.y)
      expect(Math.hypot(x - center.x, y - center.y)).toBeCloseTo(60, 6)
    }
  })

  it('tests the live hull at touchdown even when a shell passed over another ship', () => {
    const { fired, step, point } = rangeTest(0, 2400, [800, 2000])
    const sample = [...fired.entities.values()].find(e => e.kind === 'projectile')!
    for (const e of fired.entities.values()) if (e.kind === 'projectile') fired.entities.delete(e.id)
    fired.entities.set(sample.id, { ...sample, weaponId: 'weapon.gun.100mm.l30', pos: point(740),
      lifetime: 2, initialLifetime: 2, targetPos: point(860), vel: { x: 0, y: -60, z: 0 } })
    const flying = step(fired)
    expect(flying.eventLog).toEqual([])
    const first = flying.entities.get('enemy.0') as ShipEntity
    const second = flying.entities.get('enemy.1') as ShipEntity
    first.pos = point(300)
    second.angle = Math.PI / 4
    const offset = (shipContactDimensions(second).length / 2 - 1) / Math.SQRT2
    const landing = point(860)
    second.pos = { x: landing.x + offset, y: landing.y + offset, z: 0 }
    const result = step(flying)
    expect(result.eventLog.filter(e => e.type === 'weapon.hit')).toMatchObject([{ targetId: second.id, position: landing }])
    expect(result.eventLog.some(e => e.type === 'weapon.missed')).toBe(false)
    second.angle = -Math.PI / 4
    expect(step(flying).eventLog.some(e => e.type === 'weapon.missed')).toBe(true)
  })

  it('keeps a rail salvo in flight, then hits a ship between two tick positions', () => {
    const { fired, step } = rangeTest(0, 4100, [1050])
    let result = step(fired)
    expect(result.eventLog).toEqual([])
    for (let i = 0; i < 4 && !result.eventLog.length; i++) result = step(result)
    expect(result.metrics.hitCountByWeapon['weapon.gun.railgun']).toBe(3)
    expect(result.metrics.damageByWeapon['weapon.gun.railgun']).toBeGreaterThan(0)
  })
})
