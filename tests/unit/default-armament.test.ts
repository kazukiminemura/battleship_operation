import { describe, expect, it } from 'vitest'
import { designResearchLocks } from '../../src/designer/equipment-access'
import { armamentQuote } from '../../src/designer/armament-cost'
import { initialProgress, outfitFleet } from '../../src/game/campaign/progress'
import { combatShipPreviewConfig } from '../../src/game/rendering/combat-ship-config'
import { buildShip } from '../../src/game/rendering/three-ship-designer-renderer'
import { gunObstructions } from '../../src/designer/gun-obstructions'
import { LIGHT_CRUISER_ID, PROTOTYPE_HULLS, YUKIMURA_ID } from '../../src/game/data/default-armament'
import { safeYaw } from '../../src/game/simulation/turret-traverse'
import { withTurretGeometry } from '../../src/game/rendering/turret-geometry'
import { isDirectionWithinFiringArc } from '../../src/game/simulation/firing-arcs'
import { blockedByGun } from '../../src/game/simulation/gun-line-of-fire'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { getDefaultLoadout } from '../../src/game/data/weapon-catalog'
import { createInitialState, createDebugState } from '../../src/game/data/masterdata'
import { createRngStreams } from '../../src/game/simulation/random'
import { fireWeaponAtSlot } from '../../src/game/simulation/weapons'
import { designLayoutFromHLG, normalizeHLGDesign, defaultHLGDesign, validateHLGDesign, calculateHLGStats, hlgDesignToLoadout, previewWeaponsFromHLG, HLG_PART_BY_ID, findNearestValidCell, hlgGridSpec } from '../../src/designer/hlg-system'
import type { ShipEntity } from '../../src/game/simulation/types'

const expected = { destroyer: 10, cruiser: 11, battleship: 12 }
const prototypes: Record<string, { count: number; bridge: string }> = {
  [LIGHT_CRUISER_ID]: { count: 14, bridge: 'part.bridge.ca' },
  'hull.cruiser.player': { count: 17, bridge: 'part.bridge.ca' },
  'hull.battleship.basic': { count: 19, bridge: 'part.bridge.bb' },
  [YUKIMURA_ID]: { count: 19, bridge: 'part.bridge.bb' },
}
const barrels = { destroyer: 1, cruiser: 2, battleship: 3 }
describe('complete standard armament', () => {
  it('launches Yukimura with the original battleship outfit, no prototype galleries and its snowman', () => {
    const hull = HULL_CATALOG.find(h => h.templateId === YUKIMURA_ID)!
    const prototype = HULL_CATALOG.find(h => h.templateId === PROTOTYPE_HULLS.battleship)!
    const design = defaultHLGDesign(hull)
    const progress = { ...initialProgress(), stage: 2, unlocked: 2 }
    const parts = (d: typeof design) => d.components.map(c => [c.partId, c.barrels, c.mountHeight, c.weaponSlot, c.auxSlot])
    expect(parts(design)).toEqual(parts(defaultHLGDesign(prototype)))
    expect(designResearchLocks(design, progress)).toEqual([])
    expect(armamentQuote(defaultHLGDesign(hull, 'starter'), design, undefined).total).toBe(0)
    const layout = designLayoutFromHLG(hull, design)
    const loadout = hlgDesignToLoadout(hull, design)
    const state = createInitialState('battleship', 2, loadout, hull.templateId, 0, undefined, layout)
    const launched = withTurretGeometry(outfitFleet(state, progress, design, calculateHLGStats(hull, design)))
    const ship = launched.entities.get('ship.player') as ShipEntity
    expect(ship.systems).toMatchObject({ radar: 20, sonar: 20 })
    expect(ship.gallery).toHaveLength(0)
    expect(ship.weapons.map(w => w.id)).toEqual(getDefaultLoadout('battleship').map(w => w.id))
    const model = buildShip(combatShipPreviewConfig(ship))
    expect(model.getObjectByName('yamato-bridge-fittings')).toBeUndefined()
    expect(model.getObjectByName('yamato-funnel-fittings')).toBeUndefined()
    for (const name of ['yukimura-snowman', 'green-hat-crown']) {
      expect(model.getObjectByName(name)?.visible, name).toBe(true)
    }
  })

  it.each([
    [PROTOTYPE_HULLS.destroyer, 51, 1851, '集中防御'],
    [LIGHT_CRUISER_ID, 65, 4405, '集中防御'],
    [PROTOTYPE_HULLS.cruiser, 82, 6444, '完全防御'],
    [PROTOTYPE_HULLS.battleship, 105, 11206, '完全防御'],
    [YUKIMURA_ID, 104, 11206, '完全防御'],
  ] as const)('keeps %s within its VP span and clears axial fire in design and battle', (id, span, weight, scheme) => {
    const hull = HULL_CATALOG.find(h => h.templateId === id)!
    const design = defaultHLGDesign(hull)
    expect(gunObstructions(hull, design).size).toBe(0)
    const stats = calculateHLGStats(hull, design)
    expect(stats.defenseScheme).toBe(scheme)
    expect(stats.totalWeight).toBe(weight)
    expect(stats.vitalPartRatio).toBeCloseTo(span * 100 / hlgGridSpec(hull).lengthCells)
    for (const loadout of [undefined, hlgDesignToLoadout(hull, design)]) {
      const layout = loadout ? designLayoutFromHLG(hull, design) : undefined
      const state = withTurretGeometry(createInitialState(hull.shipType, 1, loadout, id, 0, undefined, layout))
      const ship = state.entities.get('ship.player') as ShipEntity
      ship.angle = 0
      for (const [slot, weapon] of ship.weapons.entries()) {
        if (weapon.type !== 'gun' && weapon.type !== 'secondary') continue
        for (const [index, mount] of weapon.mounts!.entries()) {
          for (const sign of [1, -1]) {
            if (!isDirectionWithinFiringArc(sign > 0 ? 0 : Math.PI, mount.firingArc!)) continue
            const target = { ...ship.pos, x: ship.pos.x + sign * 5000 }
            expect(blockedByGun(ship, slot, index, target), weapon.id + ' #' + index).toBe(false)
          }
        }
      }
    }
  })

  it.each([
    [LIGHT_CRUISER_ID, 'weapon.gun.155mm.l60', 4, 3, 'weapon.torpedo.560mm.oxygen', 2],
    [PROTOTYPE_HULLS.cruiser, 'weapon.gun.203mm.l50', 5, 2, 'weapon.torpedo.610mm.oxygen', 4],
  ] as const)('can train every %s main turret to either beam on the factory outfit', (id, gun, count, barrels, rack, racks) => {
    const hull = HULL_CATALOG.find(h => h.templateId === id)!
    const design = defaultHLGDesign(hull)
    expect(designResearchLocks(design, initialProgress())).toEqual([])
    expect(armamentQuote(defaultHLGDesign(hull, 'starter'), design, undefined).total).toBe(0)
    for (const loadout of [undefined, hlgDesignToLoadout(hull, design)]) {
      const layout = loadout && designLayoutFromHLG(hull, design)
      const state = withTurretGeometry(createInitialState('cruiser', 1, loadout, id, 0, undefined, layout))
      const ship = state.entities.get('ship.player') as ShipEntity
      expect(ship.weapons.find(w => w.id === rack)?.mounts).toHaveLength(racks)
      expect(ship.weapons.find(w => w.id === gun)?.mounts?.map(m => m.barrels)).toEqual(Array(count).fill(barrels))
      const mounts = ship.traverse!.mounts
      const main = mounts.filter(t => ship.weapons[t.slot]?.id === gun)
      expect(main).toHaveLength(count)
      for (const t of main) for (const sign of [-1, 1]) {
        const beam = t.home + sign * Math.PI / 2
        expect(safeYaw(t, beam, mounts)).toBe(beam)
      }
    }
  })

  it('fits all selectable hulls without overlap or lost weapon mounts', () => {
    for (const hull of HULL_CATALOG) {
      const design = defaultHLGDesign(hull)
      expect(design.components.map(c => c.partId)).toEqual(expect.arrayContaining([
        prototypes[hull.templateId]?.bridge ?? 'part.bridge.dd', 'part.boiler.light', 'part.turbine.light',
      ]))
      expect(validateHLGDesign(hull, design), hull.templateId).toEqual([])
      expect(previewWeaponsFromHLG(hull, design), hull.templateId).toHaveLength(prototypes[hull.templateId]?.count ?? expected[hull.shipType])
      const stats = calculateHLGStats(hull, design)
      expect(stats.canDeploy, hull.templateId).toBe(true)
      expect(stats.totalWeight, hull.templateId).toBeLessThanOrEqual(stats.maxWeight)
      const actual = hlgDesignToLoadout(hull, design)
      const standard = getDefaultLoadout(hull.shipType, hull.templateId)
      const tubes = previewWeaponsFromHLG(hull, design).filter(w => w.id === 'weapon.torpedo.533mm.basic')
      if (prototypes[hull.templateId]) expect(tubes).toHaveLength(0)
      else expect(tubes.length).toBeGreaterThan(0)
      // Legacy 533 mm racks use 0/180 for the opposed cruiser broadsides.
      if (hull.shipType === 'cruiser' && tubes.length) expect(tubes.map(w => w.rotation)).toEqual([0, 180])
      else expect(tubes.every(w => w.rotation === 90 || w.rotation === 270)).toBe(true)
      expect(actual.flatMap(w => w.mounts?.map(m => m.mountHeight))).toEqual(standard.flatMap(w => w.mounts?.map(m => m.mountHeight)))
      expect(actual.map(w => [w.id, w.mounts?.length, w.mounts?.map(m => m.barrels)])).toEqual(standard.map(w => [w.id, w.mounts?.length, w.mounts?.map(m => m.barrels)]))
    }
  })
  it('fires the two 10cm guns and the 12.7cm gun independently after deployment', () => {
    const hull = HULL_CATALOG.find(h => h.shipType === 'destroyer')!
    const design = defaultHLGDesign(hull)
    const state = createInitialState(hull.shipType, 1, hlgDesignToLoadout(hull, design))
    const ship = state.entities.get('ship.player') as ShipEntity
    const target = { ...ship.pos, x: ship.pos.x + 500 }
    const rng = createRngStreams(42).combat
    const first = fireWeaponAtSlot(state, ship.id, 0, target, rng)
    const second = fireWeaponAtSlot(first, ship.id, 3, target, rng)
    expect(second.eventLog.filter(e => e.type === 'weapon.fired')).toMatchObject([
      { weaponId: 'weapon.gun.100mm.l30', salvoCount: 2 },
      { weaponId: 'weapon.gun.127mm.l30', salvoCount: 1 },
    ])
    const after = second.entities.get(ship.id) as ShipEntity
    expect(after.weapons.map((w, i) => ship.weapons[i]!.ammo - w.ammo)).toEqual([2, 0, 0, 1, 0])
  })
  it('deploys the factory batteries by class while preserving the debug test ship', () => {
    for (const kind of ['destroyer', 'cruiser', 'battleship'] as const) {
      for (const state of [createInitialState(kind), createDebugState(kind)]) {
        const player = state.entities.get('ship.player') as ShipEntity
        const guns = player.weapons.filter(w => w.type === 'gun')
        const debugBB = kind === 'battleship' && state.stage === 99
        const torpedo = player.weapons.find(w => w.type === 'torpedo')
        if (kind === 'cruiser') {
          expect(guns.map(w => w.id)).toEqual(['weapon.gun.203mm.l50'])
          expect(guns[0]!.mounts?.map(m => m.mountHeight)).toEqual([0, 4, 8, 4, 0])
          expect(torpedo?.id).toBe('weapon.torpedo.610mm.oxygen')
          expect(torpedo?.mounts?.map(m => m.barrels)).toEqual([4, 4, 4, 4])
        } else if (kind === 'battleship' && !debugBB) {
          expect(guns.map(w => w.id)).toEqual(['weapon.gun.460mm.l45', 'weapon.gun.155mm.l60'])
          expect(guns[0]!.mounts?.map(m => m.mountHeight)).toEqual([0, 6, 0])
          expect(guns[1]!.mounts?.map(m => m.mountHeight)).toEqual([8, 6])
          expect(torpedo).toBeUndefined()
        } else {
          expect(guns.flatMap(w => w.mounts?.map(() => w.id) ?? [])).toEqual(debugBB
            ? ['weapon.gun.railgun', 'weapon.gun.laser', 'weapon.gun.500mm.debug']
            : ['weapon.gun.100mm.l30', 'weapon.gun.100mm.l30', 'weapon.gun.127mm.l30'])
          expect(torpedo?.id).toBe('weapon.torpedo.533mm.basic')
        }
        expect(guns.every(w => w.mounts?.every(m => m.barrels === barrels[kind]))).toBe(true)
        expect(player.weapons.every(w => w.ammo > 0 && w.mounts?.every(m => m.firingArc))).toBe(true)
      }
    }
  })
  it('does not share mutable presets or overwrite explicit empty custom loadouts', () => {
    const first = getDefaultLoadout('battleship')
    const mount = first[0]?.mounts?.[0]?.mount
    if (!mount) throw new Error('Missing standard mount')
    mount.x = 99
    expect(getDefaultLoadout('battleship')[0]?.mounts?.[0]?.mount?.x).toBe(0)
    expect((createInitialState('battleship', 1, []).entities.get('ship.player') as ShipEntity).weapons).toEqual([])
  })
  it('checks requested rotation and slot when finding placement for a new weapon kind', () => {
    const hull = HULL_CATALOG.find(h => h.shipType === 'battleship')
    if (!hull) throw new Error('Missing battleship')
    const design = defaultHLGDesign(hull), spec = hlgGridSpec(hull)
    const part = HLG_PART_BY_ID['part.weapon.weapon.aa.heavy']
    if (!part) throw new Error('Missing AA mount')
    expect(findNearestValidCell(hull, design, part, { c: spec.centerC, r: spec.topR + 25 }, 90, 6)).not.toBeNull()
    // Slot zero contains a different gun, so forcing AA into it must fail.
    expect(findNearestValidCell(hull, design, part, { c: spec.centerC, r: spec.topR + 25 }, 90, 0)).toBeNull()
  })
})

// The old HE twin had a fixed barrel count. Pounders carried player-purchased barrels.
it.each([
  ['127mm.twin', 1],
  ['68lb', 2],
  ['90lb', 2],
  ['110lb', 2],
] as const)('migrates both %s mounts in place without mutating the save', (key, barrels) => {
  const hull = HULL_CATALOG.find(h => h.shipType === 'destroyer')!
  const saved = defaultHLGDesign(hull)
  const expectedDesign = structuredClone(saved)
  for (const c of expectedDesign.components) if (c.weaponSlot === 0) c.barrels = barrels
  const old = 'part.weapon.weapon.gun.' + key
  expect(HLG_PART_BY_ID[old]).toBeUndefined()
  for (const c of saved.components.filter(c => c.weaponSlot === 0)) {
    c.partId = old
    c.barrels = 2
  }
  const restored = normalizeHLGDesign(hull, saved)
  expect(restored.components).toEqual(expectedDesign.components)
  expect(saved.components.filter(c => c.partId === old)).toHaveLength(2)
  const loadout = hlgDesignToLoadout(hull, restored)
  expect(loadout[3]?.id).toBe('weapon.gun.127mm.l30')
  expect(loadout[0]).toMatchObject({ id: 'weapon.gun.100mm.l30', barrels })
})
