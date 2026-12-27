import { systemRatings } from '../../src/game/data/system-ratings'
import { describe, expect, it } from 'vitest'
import { createDebugState, createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { defaultHLGDesign, designLayoutFromHLG, hlgDesignToLoadout } from '../../src/designer/hlg-system'
import { measureTurrets, withTurretGeometry } from '../../src/game/rendering/turret-geometry'
import { createShipVisual } from '../../src/game/rendering/combat-ship-visual'
import { updateWeaponTraverse } from '../../src/game/rendering/ship-turret-traverse'
import { safeYaw, type DeckBox, type Turret } from '../../src/game/simulation/turret-traverse'
import { combatStep } from '../../src/game/simulation/combat'
import { createRngStreams } from '../../src/game/simulation/random'
import type { CombatState } from '../../src/game/simulation/types'

const barrel: DeckBox = { x: 1, z: 0, halfX: 1, halfZ: .01, bottom: 1, top: 1.1 }
const wall = { ...barrel, x: 1, z: -1, halfX: .01, halfZ: .01 }
const turret: Turret = {
  x: 0, z: 0, home: -Math.PI / 2, yaw: -Math.PI / 2, radius: 2.1, boxes: [barrel],
  obstacles: [wall], slot: 0, index: 0, visual: 0,
}

function player(state: CombatState) {
  const ship = state.entities.get('ship.player')
  if (ship?.kind !== 'ship') throw new Error('Missing player')
  return ship
}

describe('fixed tick turret traverse', () => {
  it('trains the whole selected battery without firing, including during reload and autopilot', () => {
    const state = withTurretGeometry(createInitialState('battleship'))
    const ship = player(state)
    ship.angle = 0
    ship.autoPilot = true
    for (const weapon of ship.weapons) weapon.autoFire = false
    ship.weapons[0]!.cooldownTick = 30
    const target = { ...ship.pos, y: ship.pos.y + 1000 }
    const rng = createRngStreams(53)
    const next = combatStep(state, [{ type: 'aim.slot', actorId: ship.id, tick: 1, value: 0, target }], rng, STATIC_DATA)
    const trained = player(next)
    const guns = trained.traverse!.mounts.filter(t => t.slot === 0)
    expect(guns.length).toBeGreaterThan(1)
    const visual = createShipVisual(trained, 1)
    updateWeaponTraverse(visual.weaponMounts, trained)
    for (const t of guns) {
      // A nearby obstruction can shorten a tick's turn.
      const turn = Math.abs(t.yaw - t.home)
      expect(turn).toBeGreaterThan(0)
      expect(turn).toBeLessThanOrEqual(2 / 30 + 1e-8)
      expect(visual.weaponMounts[t.visual]!.rotation.y).toBe(t.yaw)
    }
    expect(trained.autoPilot).toBe(true)
    expect(trained.traverse!.orders).toHaveLength(0)
    expect(next.metrics.playerAmmoSpent).toBe(0)
  })

  it('changes sides through the bow instead of traversing the blind sector aft', () => {
    const state = createInitialState('battleship')
    const ship = player(state)
    ship.angle = 0
    ship.weapons = [{ ...ship.weapons[0]!, autoFire: false, mounts: undefined,
      firingArc: { center: 0, width: 1.5 * Math.PI } }]
    const yaw = turret.home + 2
    ship.traverse = { mounts: [{ ...turret, yaw, obstacles: [] }], orders: [] }
    const target = { ...ship.pos, x: ship.pos.x - 400, y: ship.pos.y + 1000 }
    const next = combatStep(state, [{ type: 'aim.slot', actorId: ship.id, tick: 1, value: 0, target }], createRngStreams(53), STATIC_DATA)
    expect(player(next).traverse!.mounts[0]!.yaw).toBeLessThan(yaw)
    expect(next.metrics.playerAmmoSpent).toBe(0)
  })

  it('stops before a thin obstruction even with clear endpoints and can back away', () => {
    const stop = safeYaw(turret, 0, [])
    expect(stop).toBeLessThan(-Math.PI / 4)
    expect(stop).toBeGreaterThan(-.82)
    expect(safeYaw({ ...turret, yaw: stop }, turret.home, [])).toBe(turret.home)
    expect(safeYaw({ ...turret, obstacles: [{ ...wall, top: .9 }] }, 0, [])).toBe(0)
  })

  it('checks the other gun at its current yaw, including the space between mounts', () => {
    const a = { ...turret, obstacles: [] }
    const b = { ...a, x: 1, z: -3, visual: 1, boxes: [{ ...barrel, x: 2, z: -3 }] }
    expect(safeYaw(a, 0, [a, b])).toBe(0)
    expect(safeYaw(a, 0, [a, { ...b, yaw: b.home - Math.PI / 2 }])).toBeLessThan(-Math.PI / 4)
  })

  it.each(['destroyer', 'cruiser', 'battleship'] as const)('starts %s guns clear and maps simulation poses to the correct meshes', kind => {
    const hull = HULL_CATALOG.find(h => h.shipType === kind)
    if (!hull) throw new Error(kind)
    const d = defaultHLGDesign(hull)
    const custom = createInitialState(kind, 1, hlgDesignToLoadout(hull, d), hull.templateId, 0, undefined, designLayoutFromHLG(hull, d))
    for (const initial of [custom, createInitialState(kind)]) {
      const ship = player(withTurretGeometry(initial))
      const visual = createShipVisual(ship, 1)
      const mounts = ship.traverse?.mounts ?? []
      expect(mounts.length).toBeGreaterThanOrEqual(3)
      for (const t of mounts) {
        const mesh = visual.weaponMounts[t.visual]
        expect(mesh?.userData.weaponId).toBe(ship.weapons[t.slot]?.id)
        expect(mesh?.rotation.y).toBeCloseTo(t.home)
        expect(safeYaw(t, t.home + .001, mounts)).toBe(t.home + .001)
      }
      const moved = mounts.map(t => ({ ...t, yaw: t.home + .001 }))
      updateWeaponTraverse(visual.weaponMounts, { ...ship, traverse: { mounts: moved, orders: [] } })
      for (const t of moved) expect(visual.weaponMounts[t.visual]?.rotation.y).toBe(t.yaw)
    }
  })

  it.each(['bridge', 'funnel'] as const)('stops the 46 cm barrels at the actual %s mesh', category => {
    const ship = player(createInitialState('battleship'))
    // Leave room for the housing itself to turn through 180 degrees.
    ship.designLayout = {
      weapons: [{ id: 'weapon.gun.460mm', type: 'gun', instanceId: 'standard.0.0', selected: false,
        mount: { x: 0, y: 0 }, name: 'Main', rotation: 0, mountHeight: 0, barrels: 3 }],
      structures: [{ category, factoryGallery: true, name: category, partId: category === 'bridge' ? 'part.bridge.bb' : 'part.funnel.large',
        instanceId: category, internal: false, rotation: 0, mount: { x: 0, y: .24 }, footprint: { length: .05, beam: .2 } }],
    }
    const [gun] = measureTurrets(ship)
    if (!gun) throw new Error('Missing 46 cm mount')
    expect(safeYaw({ ...gun, boxes: gun.boxes.slice(0, 1) }, gun.home + Math.PI, [])).toBeCloseTo(gun.home + Math.PI)
    const blocked = safeYaw(gun, gun.home + Math.PI, [])
    expect(blocked).toBeGreaterThan(gun.home + Math.PI / 2)
    expect(blocked).toBeLessThan(gun.home + Math.PI)
    ship.designLayout.structures = []
    const [clear] = measureTurrets(ship)
    if (!clear) throw new Error('Missing 46 cm mount')
    expect(safeYaw(clear, clear.home + Math.PI, [])).toBeCloseTo(clear.home + Math.PI)
  })

  it('starts all six boss turrets clear of their neighbours', () => {
    const state = withTurretGeometry(createDebugState())
    const boss = state.entities.get('ship.debug.enemy.boss.dreadnought')
    if (boss?.kind !== 'ship' || !boss.traverse) throw new Error('Missing boss traverse')
    expect(boss.traverse.mounts).toHaveLength(6)
    for (const t of boss.traverse.mounts) {
      for (const d of [-.005, .005]) expect(safeYaw(t, t.home + d, boss.traverse.mounts)).toBe(t.home + d)
    }
  })

  it('fires immediately even when the model must stop rotating at a deck obstruction', () => {
    const state = createInitialState('battleship')
    const ship = player(state)
    ship.angle = 0
    ship.autoPilot = false
    ship.weapons = ship.weapons.slice(0, 1).map(w => ({ ...w, mounts: w.mounts?.slice(0, 1), autoFire: false }))
    ship.traverse = { mounts: [turret], orders: [] }
    const target = { ...ship.pos, y: ship.pos.y - 1000 }
    const shot = { tick: 0, actorId: ship.id, type: 'fire.slot' as const, value: 0, target }
    const rng = createRngStreams(53)
    const fired = combatStep(state, [shot], rng, STATIC_DATA)
    expect(fired.metrics.playerAmmoSpent).toBe(3)
    expect(player(fired).traverse!.mounts[0]!.yaw).toBeLessThan(0)
    expect(player(fired).traverse!.orders).toHaveLength(0)
    expect(combatStep(fired, [shot], rng, STATIC_DATA).metrics.playerAmmoSpent).toBe(3)
  })

  it.each([true, false])('rejects stern shots from forward railgun and main battery (auto %s)', autoFire => {
    for (const initial of [createDebugState('battleship'), createInitialState('battleship')]) {
      const ship = player(initial)
      const enemy = [...initial.entities.values()].find(e => e.kind === 'ship' && e.team === 'enemy')!
      if (enemy.kind !== 'ship') throw new Error('Missing enemy')
      ship.angle = 0
      ship.autoPilot = false
      ship.weapons = ship.weapons.map((w, i) => ({ ...w, mounts: i === 0 ? w.mounts?.slice(0, 1) : w.mounts, autoFire: autoFire && i === 0 }))
      ship.systems = systemRatings([{ partId: 'part.aux.radar' }])
      initial.radarLocks.set(enemy.id, initial.tick)
      enemy.pos = { ...ship.pos, x: ship.pos.x - 1000 }
      initial.entities = new Map([[ship.id, ship], [enemy.id, enemy]])
      const state = withTurretGeometry(initial)
      const next = combatStep(state, autoFire ? [] : [
        { type: 'fire.slot', actorId: ship.id, tick: 0, value: 0, target: enemy.pos },
      ], createRngStreams(53), STATIC_DATA)
      const shots = next.eventLog.filter(e => e.type === 'weapon.fired' && e.sourceId === ship.id)
      expect(shots).toHaveLength(0)
      expect(player(next).traverse!.orders).toHaveLength(0)
      expect(player(next).weapons[0]!.cooldownTick).toBe(0)
      expect(player(next).weapons[0]!.ammo).toBe(ship.weapons[0]!.ammo)
      expect(next.metrics.playerAmmoSpent).toBe(0)
      // An invalid tap must not fire belatedly after the bow turns.
      player(next).angle = Math.PI
      const turned = combatStep(next, [], createRngStreams(54), STATIC_DATA)
      expect(turned.metrics.playerAmmoSpent > 0).toBe(autoFire)
    }
  })
})
