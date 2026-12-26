import { expect, it } from 'vitest'
import { armamentPrice, armamentQuote, buyArmaments } from '../../src/designer/armament-cost'
import {
  calculateHLGStats, defaultHLGDesign, HLG_PART_BY_ID, hlgDesignToLoadout, isTorpedoRack,
  mountedWeight, mountCount, normalizeHLGDesign, slotBarrels,
} from '../../src/designer/hlg-system'
import { initialProgress } from '../../src/game/campaign/progress'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'

const hull = HULL_CATALOG.find(h => h.shipType === 'destroyer' && h.minStage === 1)!
const standard = defaultHLGDesign(hull)
const rack = HLG_PART_BY_ID['part.weapon.weapon.torpedo.533mm.basic']!

it('allows one to five tubes on torpedo racks, excluding mine and depth launchers', () => {
  expect([0, 1, 2, 3, 4, 5, 6, NaN].map(n => mountCount(rack, n))).toEqual([1, 1, 2, 3, 4, 5, 5, 3])
  for (const part of Object.values(HLG_PART_BY_ID)) {
    if (part.type !== 'torpedo') continue
    const fixed = part.partId.includes('.mine.') || part.partId.includes('.depth')
    expect(isTorpedoRack(part), part.name).toBe(!fixed)
    if (fixed) {
      expect(mountCount(part, 5)).toBe(part.barrels)
      expect(mountedWeight(part, 5)).toBe(part.weight)
      expect(armamentPrice(part, 5)).toBe(part.cost)
    }
  }
})

it('retains separate counts for identical racks in different slots through restore and sortie', () => {
  const design = structuredClone(standard)
  const mounts = design.components.filter(c => c.partId === rack.partId)
  mounts[0]!.barrels = 3
  mounts[1]!.barrels = 4
  mounts[1]!.weaponSlot = 6
  const restored = normalizeHLGDesign(hull, design)
  expect(slotBarrels(restored, rack, mounts[0]!.weaponSlot)).toBe(3)
  expect(slotBarrels(restored, rack, 6)).toBe(4)
  const weapons = hlgDesignToLoadout(hull, restored).filter(w => w.id === 'weapon.torpedo.533mm.basic')
  expect(weapons.map(w => [w.barrels, w.mounts?.[0]?.barrels])).toEqual([[3, 3], [4, 4]])
  const before = calculateHLGStats(hull, standard)
  const after = calculateHLGStats(hull, restored)
  expect(after.totalWeight - before.totalWeight).toBe(mountedWeight(rack, 4) - rack.weight)
  expect(after.totalFirepower - before.totalFirepower).toBe(rack.firepower! / 3)
})

it('credits legacy full racks and only charges for additional tubes once', () => {
  const design = structuredClone(standard)
  const source = design.components.find(c => c.partId === rack.partId)!
  design.components.push({ ...source, instanceId: 'extra' })
  const stock = { [rack.partId]: 1 }
  expect(armamentQuote(design, standard, undefined).total).toBe(rack.cost)
  expect(armamentQuote(design, standard, stock).total).toBe(0)
  for (const mount of design.components) if (mount.partId === rack.partId) mount.barrels = 5
  const quote = armamentQuote(design, standard, stock)
  expect(quote.total).toBe(3 * (armamentPrice(rack, 5) - rack.cost))
  const paid = buyArmaments({ ...initialProgress(), credits: quote.total, armaments: stock }, quote)!
  expect(armamentQuote(design, standard, paid.armaments).total).toBe(0)
})
