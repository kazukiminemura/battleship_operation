import { describe, expect, it } from 'vitest'
import { firingArcForWeapon, firingArcLabel, isDirectionWithinFiringArc } from '../../src/game/simulation/firing-arcs'
import { createInitialState } from '../../src/game/data/masterdata'
import { generateAutoFireCommands } from '../../src/game/simulation/player-auto-commands'
import { SeededRandom } from '../../src/game/simulation/random'
import type { ShipEntity } from '../../src/game/simulation/types'
import { weaponFamilies } from '../../src/game/data/weapon-branches'
import { fireWeaponAtSlot, slotAim } from '../../src/game/simulation/weapons'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { blankDesign, designLayoutFromHLG, HLG_PART_BY_ID, hlgDesignToLoadout, hlgGridSpec, makeComponent } from '../../src/designer/hlg-system'
import { withTurretGeometry } from '../../src/game/rendering/turret-geometry'
import { turretPivot } from '../../src/game/simulation/turret-traverse'
import { createShipVisual } from '../../src/game/rendering/combat-ship-visual'
import { Vector3 } from 'three'

describe('firing arcs', () => {
  it('locks only the seven advanced branches to the bow, even on aft mounts', () => {
    const hull = HULL_CATALOG.find(h => h.templateId === 'hull.battleship.basic')!
    const spec = hlgGridSpec(hull)
    for (const group of weaponFamilies.special.groups) for (const column of group.columns) {
      const fixed = ['LB', 'CP', 'PL', 'BE', 'RG', 'RC', 'GW'].includes(column.key)
      for (const id of column.ids) {
        const part = HLG_PART_BY_ID[id]!
        expect(part.fixedRotation, id).toBe(fixed ? 0 : undefined)
        if (!fixed) continue
        const design = blankDesign(hull)
        design.components = [makeComponent(part, { c: spec.centerC, r: Math.floor(spec.rows * .7) }, 180, 0)]
        const arc = hlgDesignToLoadout(hull, design)[0]!.mounts![0]!.firingArc!
        expect(firingArcLabel(arc), id).toBe('前方 30°')
        for (const side of [-1, 1]) {
          expect(isDirectionWithinFiringArc(side * Math.PI / 12, arc)).toBe(true)
          expect(isDirectionWithinFiringArc(side * .27, arc)).toBe(false)
        }
      }
    }
  })

  it.each(['railgun', 'wave', 'laser.band4', 'beam.plasma'])('rejects side and stern fire with a stale full-circle %s mount', name => {
    const state = createInitialState('battleship')
    const ship = state.entities.get('ship.player') as ShipEntity
    ship.angle = Math.PI / 2
    const gun = ship.weapons[0]!
    gun.id = 'weapon.gun.' + name
    gun.mounts = [{ mount: { x: 0, y: 0 }, firingArc: { center: Math.PI, width: Math.PI * 2 } }]
    for (const [dx, dy] of [[2000, 0], [0, -2000]] as const) {
      const target = { x: ship.pos.x + dx, y: ship.pos.y + dy, z: 0 }
      expect(slotAim(ship, 0, target).obstruction).toBe('射角外')
      expect(fireWeaponAtSlot(state, ship.id, 0, target, new SeededRandom(1))).toBe(state)
    }
  })

  it.each([0, 90, 180, 270] as const)('centers the same aft mount on its %i degree barrel', rotation => {
    const hull = HULL_CATALOG.find(h => h.templateId === 'hull.battleship.basic')!
    const spec = hlgGridSpec(hull)
    const design = blankDesign(hull)
    const part = HLG_PART_BY_ID['part.weapon.weapon.gun.406mm.twin']!
    design.components = [makeComponent(part, { c: spec.centerC, r: Math.floor(spec.rows * .6) }, rotation, 0)]
    const arc = hlgDesignToLoadout(hull, design)[0]!.mounts![0]!.firingArc!
    const bearing = rotation * Math.PI / 180
    expect(arc.center).toBeCloseTo(rotation === 270 ? -Math.PI / 2 : bearing)
    expect(arc.width).toBeCloseTo(320 * Math.PI / 180)
    expect(isDirectionWithinFiringArc(bearing + Math.PI, arc)).toBe(false)
  })

  it.each([-1, 1])('aims the paired pulse guns outboard on side %i', side => {
    const hull = HULL_CATALOG.find(h => h.templateId === 'hull.cruiser.player')!
    const spec = hlgGridSpec(hull)
    const part = HLG_PART_BY_ID['part.weapon.weapon.secondary.pulse.30mm']!
    const design = blankDesign(hull)
    design.components = [-1, 1].map(sign => makeComponent(part,
      { c: spec.centerC + sign * 5, r: Math.floor(spec.rows / 2) }, sign < 0 ? 270 : 90, 0))
    const loadout = hlgDesignToLoadout(hull, design)
    const arc = loadout[0]!.mounts![side < 0 ? 0 : 1]!.firingArc!
    expect(firingArcLabel(arc)).toBe(side < 0 ? '左舷 220°' : '右舷 220°')
    expect(isDirectionWithinFiringArc(-side * Math.PI / 2, arc)).toBe(false)
    const state = createInitialState('cruiser', 1, loadout, hull.templateId, 0, undefined, designLayoutFromHLG(hull, design))
    const player = state.entities.get('ship.player') as ShipEntity
    player.angle = 0
    player.weapons[0]!.autoFire = true
    const enemy = state.entities.get('ship.enemy.boat.01') as ShipEntity
    const target = { ...player.pos, y: player.pos.y + side * 400 }
    state.entities.set(enemy.id, { ...enemy, pos: target, vel: { x: 0, y: 0, z: 0 } })
    const commands = generateAutoFireCommands({
      ...state, detectedByPlayer: new Set([enemy.id]), radarLocks: new Map([[enemy.id, state.tick]]),
    })
    expect(commands).toContainEqual(expect.objectContaining({ type: 'fire.slot', value: 0, target }))
    const measured = withTurretGeometry(state)
    const ship = measured.entities.get(player.id) as ShipEntity
    const turret = ship.traverse!.mounts.find(t => t.index === (side < 0 ? 0 : 1))!
    const pivot = turretPivot(ship, turret)
    expect((pivot.y - ship.pos.y) * side).toBeGreaterThan(0)
    const visual = createShipVisual(ship, 1)
    const mesh = visual.weaponMounts[turret.visual]!
    expect(mesh.getWorldPosition(new Vector3()).y).toBeCloseTo(pivot.y - ship.pos.y)
    const broadside = fireWeaponAtSlot(measured, ship.id, 0, { ...target, x: pivot.x }, new SeededRandom(42))
    expect(broadside.eventLog.find(e => e.type === 'weapon.fired')?.salvoCount).toBe(4)
    const fired = fireWeaponAtSlot(state, player.id, 0, target, new SeededRandom(42))
    const shots = [...fired.entities.values()].filter(e => e.kind === 'projectile')
    expect(shots).toHaveLength(4)
    for (const shot of shots) {
      expect((shot.pos.y - player.pos.y) * side).toBeGreaterThan(0)
      expect(shot.vel.y * side).toBeGreaterThan(0)
    }
  })

  it.each([
    ['533mm.basic', 0, '左舷'], ['533mm.basic', 90, '前方'],
    ['533mm.basic', 180, '右舷'], ['533mm.basic', 270, '後方'],
    ['610mm.oxygen', 90, '右舷'], ['610mm.oxygen', 270, '左舷'],
  ] as const)('follows the opening of launcher %s at %i degrees', (id, rotation, direction) => {
    const hull = HULL_CATALOG.find(h => h.templateId === 'hull.cruiser.player')!
    const spec = hlgGridSpec(hull)
    const part = HLG_PART_BY_ID['part.weapon.weapon.torpedo.' + id]!
    const design = blankDesign(hull)
    design.components = [makeComponent(part, { c: spec.centerC - 4, r: Math.floor(spec.rows / 2) }, rotation, 0)]
    const mount = hlgDesignToLoadout(hull, design)[0]!.mounts![0]!
    expect(firingArcLabel(mount.firingArc!)).toBe(direction + ' 86°')
  })

  it.each([-1, 1])('fires only the two outward cruiser launchers on side %i', side => {
    const arc = firingArcForWeapon('torpedo', { x: side * .65, y: 0 })
    expect(firingArcLabel(arc)).toBe(side < 0 ? '左舷 86°' : '右舷 86°')
    expect(isDirectionWithinFiringArc(side * Math.PI / 2, arc)).toBe(true)
    expect(isDirectionWithinFiringArc(-side * Math.PI / 2, arc)).toBe(false)

    const state = createInitialState('cruiser')
    const player = state.entities.get('ship.player') as ShipEntity
    const slot = player.weapons.findIndex(w => w.type === 'torpedo')
    const enemy = state.entities.get('ship.enemy.boat.01') as ShipEntity
    const target = { ...player.pos, y: player.pos.y + side * 500 }
    state.entities.set(player.id, { ...player, angle: 0,
      weapons: player.weapons.map((w, i) => ({ ...w, autoFire: i === slot })) })
    state.entities.set(enemy.id, { ...enemy, pos: target, vel: { x: 0, y: 0, z: 0 } })
    const commands = generateAutoFireCommands({
      ...state, detectedByPlayer: new Set([enemy.id]), radarLocks: new Map([[enemy.id, state.tick]]),
    })
    expect(commands).toContainEqual(expect.objectContaining({ type: 'fire.slot', value: slot, target }))
    const fired = fireWeaponAtSlot(state, player.id, slot, target, new SeededRandom(42))
    const shots = [...fired.entities.values()].filter(e => e.kind === 'projectile')
    expect(shots).toHaveLength(8)
    for (const shot of shots) {
      expect((shot.pos.y - player.pos.y) * side).toBeGreaterThan(0)
      expect(shot.vel.y * side).toBeGreaterThan(0)
    }
  })

  it('changes large gun arcs by fore and aft placement', () => {
    const foreGun = firingArcForWeapon('gun', { x: 0, y: -0.72 })
    const aftGun = firingArcForWeapon('gun', { x: 0, y: 0.72 })
    expect(isDirectionWithinFiringArc(0, foreGun)).toBe(true)
    expect(isDirectionWithinFiringArc(Math.PI, foreGun)).toBe(false)
    expect(isDirectionWithinFiringArc(Math.PI, aftGun)).toBe(true)
    expect(isDirectionWithinFiringArc(0, aftGun)).toBe(false)
  })

  it('keeps AA mounts all-around', () => {
    const aa = firingArcForWeapon('aa', { x: 0.8, y: 0.8 })
    expect(isDirectionWithinFiringArc(0, aa)).toBe(true)
    expect(isDirectionWithinFiringArc(Math.PI, aa)).toBe(true)
  })

  it('keeps rapid secondary guns all-around near the centerline', () => {
    const rapidGun = firingArcForWeapon('secondary', { x: 0.3, y: 0 })
    expect(isDirectionWithinFiringArc(0, rapidGun)).toBe(true)
    expect(isDirectionWithinFiringArc(Math.PI, rapidGun)).toBe(true)
    expect(isDirectionWithinFiringArc(Math.PI / 2, rapidGun)).toBe(true)
    expect(isDirectionWithinFiringArc(-Math.PI / 2, rapidGun)).toBe(true)
  })
})
