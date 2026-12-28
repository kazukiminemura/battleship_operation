import { describe, expect, it } from 'vitest'
import { calculateHLGStats, defaultHLGDesign, HLG_PART_BY_ID, hlgDesignToLoadout, normalizeHLGDesign, slotBarrels } from '../../src/designer/hlg-system'
import { quickOutfit } from '../../src/designer/quick-outfit'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { createInitialState } from '../../src/game/data/masterdata'
import { isMetricLauncher } from '../../src/game/data/gun-mount-geometry'
import { SeededRandom } from '../../src/game/simulation/random'
import type { ShipEntity } from '../../src/game/simulation/types'
import { fireWeaponAtSlot } from '../../src/game/simulation/weapons'

const basic = HULL_CATALOG.filter(h => h.minStage === 1)
const destroyer = basic.find(h => h.shipType === 'destroyer')!

describe('quick outfit', () => {
  it('does not install an unavailable starter in a free slot', () => {
    const stock = defaultHLGDesign(destroyer)
    const design = { ...stock, components: stock.components.filter(c => c.category !== 'weapon') }
    expect(quickOutfit(destroyer, design, 'gun', true, [])).toEqual({ reason: '使用できる兵装がありません' })
  })

  it('repairs mixed starter racks without changing all-quad designs', () => {
    const design = defaultHLGDesign(destroyer)
    const racks = (d: typeof design) => d.components.filter(c => c.partId.endsWith('.torpedo.533mm.basic'))
    const [first, second] = racks(design)
    first!.barrels = 4
    expect(racks(normalizeHLGDesign(destroyer, design)).map(c => c.barrels)).toEqual([3, 3])
    second!.barrels = 4
    const restored = normalizeHLGDesign(destroyer, design)
    expect(racks(restored).map(c => c.barrels)).toEqual([4, 4])
    expect(slotBarrels(restored, HLG_PART_BY_ID[first!.partId]!, first!.weaponSlot)).toBe(4)
  })
  for (const hull of basic) {
    it(`${hull.name} adds a forward contact mine without replacing existing weapons`, () => {
      const design = defaultHLGDesign(hull)
      const result = quickOutfit(hull, design, 'mine')
      if ('reason' in result) throw new Error(result.reason)
      expect(result.design.components).toEqual([...design.components, result.added])
      const mine = hlgDesignToLoadout(hull, result.design).find(w => w.id === 'weapon.torpedo.mine.contact')
      expect(mine?.firingArc?.center).toBe(0)
    })

    it.each(['gun', 'aa', 'torpedo'] as const)(`${hull.name} adds one fireable %s mount facing the nearest end`, role => {
      const design = defaultHLGDesign(hull)
      const snapshot = structuredClone(design)
      const result = quickOutfit(hull, design, role)
      if ('reason' in result) throw new Error(result.reason)
      expect(design).toEqual(snapshot)
      expect(quickOutfit(hull, design, role)).toEqual(result)
      expect(result.design.components).toEqual([...snapshot.components, result.added])
      if (role === 'torpedo' && hull.shipType === 'battleship') {
        // The battleship prototype carries no torpedoes. Use a fresh starter rack.
        expect(result.added).toMatchObject({ partId: 'part.weapon.weapon.torpedo.533mm.basic', barrels: 3 })
        expect(design.components.some(c => c.weaponSlot === result.added.weaponSlot)).toBe(false)
      } else {
        const existing = design.components.find(c => c.partId === result.added.partId && c.weaponSlot === result.added.weaponSlot)
        expect(existing).toBeDefined()
        if (role === 'torpedo') expect(result.added.barrels).toBe(existing!.barrels)
      }
      expect(calculateHLGStats(hull, result.design).canDeploy).toBe(true)

      // Fire the new mount in isolation so a neighbour cannot mask a broken mount.
      const group = hlgDesignToLoadout(hull, result.design).find(w => w.instanceId === `slot.${result.added.weaponSlot}`)!
      expect(group.type).toBe(role)
      const mount = group.mounts!.find(m => m.instanceId === result.added.instanceId)!
      const forward = isMetricLauncher(group.id) ? 90 : 0
      expect(result.added.rotation).toBe(forward + (mount.mount!.y > 0 ? 180 : 0))
      const state = createInitialState(hull.shipType, 1, [{ ...group, mounts: [mount] }])
      const player = state.entities.get('ship.player') as ShipEntity
      const bearing = player.angle + mount.firingArc!.center
      const target = { x: player.pos.x + Math.cos(bearing) * 450, y: player.pos.y + Math.sin(bearing) * 450, z: 0 }
      const fired = fireWeaponAtSlot(state, player.id, 0, target, new SeededRandom(1))
      expect(fired.eventLog.some(e => e.type === 'weapon.fired')).toBe(true)
    })
  }

  it('uses a starting weapon for a new group and allocates a unique ID after a removal', () => {
    const design = defaultHLGDesign(destroyer)
    design.components = design.components.filter(c => HLG_PART_BY_ID[c.partId]?.type !== 'torpedo')
    design.components[0]!.instanceId = `quick.${design.components.length + 1}`
    const result = quickOutfit(destroyer, design, 'torpedo')
    if ('reason' in result) throw new Error(result.reason)
    expect(result.added.partId).toBe('part.weapon.weapon.torpedo.533mm.basic')
    expect(design.components.some(c => c.instanceId === result.added.instanceId)).toBe(false)
    expect(design.components.some(c => c.weaponSlot === result.added.weaponSlot)).toBe(false)
  })

  it('does not replace another weapon when there is no free group', () => {
    const hull = HULL_CATALOG.find(h => h.templateId === 'hull.bb.fast')!
    const design = defaultHLGDesign(hull, 'starter')
    // Fill all eight groups with separate mounts before requesting a new weapon type.
    design.components = design.components.filter(c => HLG_PART_BY_ID[c.partId]?.type !== 'torpedo')
    design.components.filter(c => c.weaponSlot != null).forEach((c, i) => { c.weaponSlot = Math.min(i, 7) })
    expect(calculateHLGStats(hull, design).canDeploy).toBe(true)
    expect(quickOutfit(hull, design, 'torpedo')).toEqual({ reason: expect.stringContaining('枠') })
  })

  it('rejects excess weight without touching the original design', () => {
    const design = defaultHLGDesign(destroyer)
    // Leave less than one 50 t starter mount available.
    design.components = design.components.filter(c => c.category !== 'aux' && !c.partId.includes('depth'))
    design.components.find(c => c.partId.endsWith('127mm.l30'))!.barrels = 2
    design.armorPlan = { belt: '31cm', deck: '36cm', bulkhead: 5 }
    const stats = calculateHLGStats(destroyer, design)
    expect(stats.maxWeight - stats.totalWeight).toBeLessThan(50)
    expect(calculateHLGStats(destroyer, design).canDeploy).toBe(true)
    const snapshot = structuredClone(design)
    expect(quickOutfit(destroyer, design, 'gun')).toEqual({ reason: expect.stringContaining('重量') })
    expect(design).toEqual(snapshot)
  })
})
