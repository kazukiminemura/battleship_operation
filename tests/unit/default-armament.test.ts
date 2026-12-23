import { describe, expect, it } from 'vitest'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { getDefaultLoadout } from '../../src/game/data/weapon-catalog'
import { createInitialState, createDebugState } from '../../src/game/data/masterdata'
import { defaultHLGDesign, validateHLGDesign, calculateHLGStats, hlgDesignToLoadout, previewWeaponsFromHLG, HLG_PART_BY_ID, findNearestValidCell, hlgGridSpec } from '../../src/designer/hlg-system'
import type { ShipEntity } from '../../src/game/simulation/types'

const expected = { destroyer: 10, cruiser: 14, battleship: 17 }
const presets = {
  destroyer: { gun: '127mm.twin', secondary: undefined, torpedo: 'dd', barrels: 2, elevation: 4 },
  cruiser: { gun: '203mm', secondary: '127mm.twin', torpedo: 'cl', barrels: 2, elevation: 4 },
  battleship: { gun: '460mm', secondary: '127mm.bb', torpedo: 'bb', barrels: 3, elevation: 6 },
}
describe('complete standard armament', () => {
  it('fits all selectable hulls without overlap or lost weapon mounts', () => {
    for (const hull of HULL_CATALOG) {
      const design = defaultHLGDesign(hull)
      expect(validateHLGDesign(hull, design), hull.templateId).toEqual([])
      expect(previewWeaponsFromHLG(hull, design), hull.templateId).toHaveLength(expected[hull.shipType])
      const stats = calculateHLGStats(hull, design)
      expect(stats.canDeploy, hull.templateId).toBe(true)
      expect(stats.totalWeight, hull.templateId).toBeLessThanOrEqual(stats.maxWeight)
      const actual = hlgDesignToLoadout(hull, design)
      const standard = getDefaultLoadout(hull.shipType)
      const tubes = previewWeaponsFromHLG(hull, design).filter(w => w.type === 'torpedo')
      expect(tubes.every(w => w.rotation === 90 || w.rotation === 270)).toBe(true)
      expect(actual.flatMap(w => w.mounts?.map(m => m.mountHeight))).toEqual(standard.flatMap(w => w.mounts?.map(m => m.mountHeight)))
      expect(actual.map(w => [w.id, w.mounts?.length, w.mounts?.map(m => m.barrels)])).toEqual(standard.map(w => [w.id, w.mounts?.length, w.mounts?.map(m => m.barrels)]))
    }
  })
  it('uses the richer standard in both ordinary and debug combat', () => {
    for (const kind of ['destroyer', 'cruiser', 'battleship'] as const) {
      for (const state of [createInitialState(kind), createDebugState(kind)]) {
        const player = state.entities.get('ship.player') as ShipEntity
        const preset = presets[kind]
        const guns = player.weapons.filter(w => w.type === 'gun')
        if (kind === 'battleship' && state.stage === 99) {
          expect(guns.map(w => w.id)).toEqual(['weapon.gun.railgun', 'weapon.gun.laser', 'weapon.gun.460mm'])
        } else expect(guns.every(w => w.id === `weapon.gun.${preset.gun}`)).toBe(true)
        const mounts = guns.flatMap(w => w.mounts ?? [])
        expect(mounts.map(m => m.mountHeight)).toEqual([0, preset.elevation, 0])
        expect(mounts.every(m => m.barrels === preset.barrels)).toBe(true)
        const secondary = player.weapons.filter(w => w.type === 'secondary')
        expect(secondary).toHaveLength(kind === 'destroyer' ? 0 : kind === 'cruiser' ? 1 : 2)
        expect(secondary.every(w => w.id === `weapon.secondary.${preset.secondary}` && w.barrels === 2)).toBe(true)
        const torpedo = player.weapons.find(w => w.type === 'torpedo')
        expect(torpedo?.id).toBe(`weapon.torpedo.610mm.${preset.torpedo}`)
        expect(torpedo?.mounts?.every(m => m.barrels === 3)).toBe(true)
        expect(player.weapons.reduce((sum, w) => sum + (w.mounts?.length ?? 1), 0)).toBe(expected[kind])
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
