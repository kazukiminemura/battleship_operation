import { describe, expect, it } from 'vitest'
import { initialProgress } from '../../src/game/campaign/progress'
import { HULL_CATALOG, NATIONAL_HULLS } from '../../src/game/data/hull-catalog'
import { ARMOR_WEIGHT_K, createInitialState } from '../../src/game/data/masterdata'
import { KNOTS_PER_UNIT } from '../../src/game/simulation/movement'
import { isMetricLauncher } from '../../src/game/rendering/metric-armament'
import type { ShipEntity } from '../../src/game/simulation/types'
import { neededResearch } from '../../src/designer/equipment-access'
import { equipmentTrees } from '../../src/designer/equipment-catalog'
import { calculateHLGStats, defaultHLGDesign, equipAuxiliary, HLG_PARTS, HLG_PART_BY_ID, hlgDesignToLoadout, hlgGridSpec, type HLGDesign } from '../../src/designer/hlg-system'
import { optimalOutfit } from '../../src/designer/optimal-outfit'
import { gunObstructions } from '../../src/designer/gun-obstructions'

function expectOrganized(hull: typeof HULL_CATALOG[number], design: HLGDesign) {
  const flat = { ...design, components: design.components.map(c => ({ ...c, mountHeight: 0 })) }
  const blockedCount = (layout: HLGDesign) => [...gunObstructions(hull, layout).values()].flatMap(g => g.blockers).length
  expect(blockedCount(design)).toBeLessThan(blockedCount(flat))
  if (hull.templateId === 'hull.dd.improved') {
    expect(blockedCount(design)).toBe(0)
    expect(design.components.filter(c => c.partId.includes('.gun.')).sort((a, b) => a.cell.r - b.cell.r)
      .map(c => c.mountHeight)).toEqual([0, 2, 2, 0])
  }
  const { centerC, topR, lengthCells } = hlgGridSpec(hull)
  const turbine = design.components.find(c => c.category === 'turbine')!
  const bridge = design.components.find(c => c.category === 'bridge')!
  for (const { category, cell, rotation, partId, barrels, mountHeight } of design.components) {
    const type = HLG_PART_BY_ID[partId]!.type
    if (category === 'boiler') expect(cell.r).toBeLessThan(turbine.cell.r)
    if (category === 'funnel') expect(cell.r).toBeGreaterThan(bridge.cell.r)
    if (category === 'aux' || category === 'armor') continue
    if (type === 'gun') expect(rotation).toBe(cell.r < topR + lengthCells / 2 ? 0 : 180)
    const metric = isMetricLauncher(partId.replace('part.weapon.', ''))
    if (cell.c === centerC) {
      if (type === 'torpedo') expect(rotation).toBe(metric ? 90 : 0)
      continue
    }
    expect(['aa', 'secondary', 'torpedo']).toContain(type)
    expect(rotation).toBe(!metric && cell.c < centerC ? 270 : 90)
    expect(design.components.some(other => other.partId === partId && other.barrels === barrels &&
      (other.mountHeight ?? 0) === (mountHeight ?? 0) &&
      other.cell.r === cell.r && other.cell.c + cell.c === centerC * 2)).toBe(true)
  }
}

describe('optimal outfit', () => {
  const battleship = HULL_CATALOG.find(h => h.shipType === 'battleship')!

  it.each(HULL_CATALOG.filter(h => h.shipType === 'battleship'))('staggers mirrored pulse batteries on $templateId', hull => {
    const progress = initialProgress()
    progress.equipment = ['defense-1', 'defense-2']
    const parts = HLG_PARTS.filter(p => !neededResearch(p.partId, hull.shipType, progress))
    const design = optimalOutfit(hull, defaultHLGDesign(hull), parts)!
    const mounts = design.components.filter(c => c.partId.endsWith('.pulse.30mm'))
    const { centerC } = hlgGridSpec(hull)
    expect(mounts).toHaveLength(4)
    expect(new Set(mounts.map(c => c.cell.r)).size).toBe(2)
    expect(new Set(mounts.map(c => Math.abs(c.cell.c - centerC))).size).toBe(2)
    expectOrganized(hull, design)
    expect(gunObstructions(hull, design).size).toBe(0)
    expect(calculateHLGStats(hull, design).canDeploy).toBe(true)
    expect(optimalOutfit(hull, design, parts)).toEqual(design)
  })

  it('uses researched weapons and keeps armor and auxiliary equipment', () => {
    const progress = initialProgress()
    progress.equipment = equipmentTrees.flatMap(tree => tree.nodes.map(n => n.id))
    const parts = HLG_PARTS.filter(p => !neededResearch(p.partId, battleship.shipType, progress))
    const current = equipAuxiliary(battleship, defaultHLGDesign(battleship), HLG_PART_BY_ID['part.aux.radar']!)
    current.armorPlan.belt = '10cm'
    const snapshot = structuredClone(current)
    const next = optimalOutfit(battleship, current, parts)!
    expectOrganized(battleship, next)
    expect(current).toEqual(snapshot)
    expect(next.armorPlan).toEqual(current.armorPlan)
    expect(next.components).toContainEqual(current.components.at(-1))
    const start = initialProgress()
    expect(next.components.some(c => neededResearch(c.partId, battleship.shipType, start))).toBe(true)
    const stats = calculateHLGStats(battleship, next)
    expect(stats.canDeploy).toBe(true)
    const loadout = hlgDesignToLoadout(battleship, next)
    const mission = createInitialState(battleship.shipType, 1, loadout, battleship.templateId,
      stats.armorDefense, undefined, undefined, stats.speed)
    const ship = mission.entities.get('ship.player') as ShipEntity
    expect(ship.maxSpeed * KNOTS_PER_UNIT).toBeCloseTo(stats.speed)
    expect(ship.weapons.map(w => w.id)).toEqual(loadout.map(w => w.id))
    const legacy = createInitialState(battleship.shipType, 1, loadout, battleship.templateId, stats.armorDefense)
    const legacyShip = legacy.entities.get('ship.player') as ShipEntity
    expect(legacyShip.maxSpeed).toBeCloseTo(battleship.maxSpeed / (1 + stats.armorDefense * ARMOR_WEIGHT_K))
  })

  it('leaves the original intact when retained equipment is unavailable', () => {
    const radar = HLG_PART_BY_ID['part.aux.radar']!
    const current = equipAuxiliary(battleship, defaultHLGDesign(battleship), radar)
    const snapshot = structuredClone(current)
    expect(optimalOutfit(battleship, current, HLG_PARTS.filter(p => p !== radar))).toBeNull()
    expect(current).toEqual(snapshot)
  })

  for (const hull of [...HULL_CATALOG, ...NATIONAL_HULLS.filter(h => /\.jp\.dd\.(2|twin)$/.test(h.templateId))]) {
    it(hull.templateId, () => {
      const progress = initialProgress()
      const parts = HLG_PARTS.filter(p => !neededResearch(p.partId, hull.shipType, progress))
      const standard = defaultHLGDesign(hull)
      const before = calculateHLGStats(hull, standard)
      const empty = { ...standard, components: [] }
      const design = optimalOutfit(hull, empty, parts)!
      expectOrganized(hull, design)
      expect(empty.components).toEqual([])
      expect(design.hullTemplateId).toBe(hull.templateId)
      const after = calculateHLGStats(hull, design)
      expect(after.speed).toBeGreaterThan(before.speed)
      expect(after.warnings).toEqual([])
      expect(after.boilerPowerProvided).toBeGreaterThanOrEqual(after.turbinePowerRequired + after.auxPowerRequired)
      expect(after.totalFirepower).toBeGreaterThan(before.totalFirepower)
      expect(after.totalAntiAir).toBeGreaterThan(before.totalAntiAir)
      expect(design.components.every(c => parts.some(p => p.partId === c.partId))).toBe(true)
      expect(hlgDesignToLoadout(hull, design).flatMap(w => w.mounts)).toHaveLength(
        design.components.filter(c => c.category === 'weapon').length)
      expect(optimalOutfit(hull, design, parts)).toEqual(design)
    })
  }
})
