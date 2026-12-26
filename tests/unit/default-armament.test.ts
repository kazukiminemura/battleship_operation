import { describe, expect, it } from 'vitest'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { getDefaultLoadout } from '../../src/game/data/weapon-catalog'
import { createInitialState, createDebugState } from '../../src/game/data/masterdata'
import { createRngStreams } from '../../src/game/simulation/random'
import { fireWeaponAtSlot } from '../../src/game/simulation/weapons'
import { normalizeHLGDesign, defaultHLGDesign, validateHLGDesign, calculateHLGStats, hlgDesignToLoadout, previewWeaponsFromHLG, HLG_PART_BY_ID, findNearestValidCell, hlgGridSpec } from '../../src/designer/hlg-system'
import type { ShipEntity } from '../../src/game/simulation/types'

const expected = { destroyer: 10, cruiser: 11, battleship: 12 }
const barrels = { destroyer: 1, cruiser: 2, battleship: 3 }
describe('complete standard armament', () => {
  it('fits all selectable hulls without overlap or lost weapon mounts', () => {
    for (const hull of HULL_CATALOG) {
      const design = defaultHLGDesign(hull)
      expect(design.components.map(c => c.partId)).toEqual(expect.arrayContaining([
        'part.bridge.dd', 'part.boiler.light', 'part.turbine.light',
      ]))
      expect(validateHLGDesign(hull, design), hull.templateId).toEqual([])
      expect(previewWeaponsFromHLG(hull, design), hull.templateId).toHaveLength(expected[hull.shipType])
      const stats = calculateHLGStats(hull, design)
      expect(stats.canDeploy, hull.templateId).toBe(true)
      expect(stats.totalWeight, hull.templateId).toBeLessThanOrEqual(stats.maxWeight)
      const actual = hlgDesignToLoadout(hull, design)
      const standard = getDefaultLoadout(hull.shipType)
      const tubes = previewWeaponsFromHLG(hull, design).filter(w => w.id === 'weapon.torpedo.533mm.basic')
      expect(tubes.length).toBeGreaterThan(0)
      expect(tubes.every(w => w.rotation === 90 || w.rotation === 270)).toBe(true)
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
  it('uses only starter batteries except the debug gun overrides', () => {
    for (const kind of ['destroyer', 'cruiser', 'battleship'] as const) {
      for (const state of [createInitialState(kind), createDebugState(kind)]) {
        const player = state.entities.get('ship.player') as ShipEntity
        const elevation = kind === 'battleship' ? 6 : 4
        const guns = player.weapons.filter(w => w.type === 'gun')
        const gunIds = guns.flatMap(w => w.mounts?.map(() => w.id) ?? [])
        expect(gunIds).toEqual(kind === 'battleship' && state.stage === 99
          ? ['weapon.gun.railgun', 'weapon.gun.laser', 'weapon.gun.500mm.debug']
          : ['weapon.gun.100mm.l30', 'weapon.gun.100mm.l30', 'weapon.gun.127mm.l30'])
        const mounts = guns.flatMap(w => w.mounts ?? [])
        expect(mounts.map(m => m.mountHeight)).toEqual([0, elevation, 0])
        expect(mounts.every(m => m.barrels === barrels[kind])).toBe(true)
        const debugBB = kind === 'battleship' && state.stage === 99
        const extra = player.weapons.filter(w => w.type === 'secondary' || w.type === 'missile')
        expect(extra.map(w => w.id)).toEqual(debugBB ? ['weapon.secondary.research.laser'] : [])
        const torpedo = player.weapons.find(w => w.type === 'torpedo')
        expect(torpedo?.id).toBe('weapon.torpedo.533mm.basic')
        expect(torpedo?.mounts?.every(m => m.barrels === 3)).toBe(true)
        expect(player.weapons.reduce((sum, w) => sum + (w.mounts?.length ?? 1), 0)).toBe(expected[kind] + (debugBB ? 3 : 0))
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

it('replaces the retired player HE guns in place on load without changing the source design', () => {
  const hull = HULL_CATALOG.find(h => h.shipType === 'destroyer')!
  const saved = defaultHLGDesign(hull)
  const expectedDesign = structuredClone(saved)
  const old = 'part.weapon.weapon.gun.127mm.twin'
  expect(HLG_PART_BY_ID[old]).toBeUndefined()
  for (const c of saved.components.filter(c => c.weaponSlot === 0)) {
    c.partId = old
    c.barrels = 2
  }
  const restored = normalizeHLGDesign(hull, saved)
  expect(restored.components).toEqual(expectedDesign.components)
  expect(saved.components.filter(c => c.partId === old)).toHaveLength(2)
  expect(hlgDesignToLoadout(hull, restored)[3]?.id).toBe('weapon.gun.127mm.l30')
  expect(hlgDesignToLoadout(hull, restored)[0]).toMatchObject({ id: 'weapon.gun.100mm.l30', barrels: 1 })
})
