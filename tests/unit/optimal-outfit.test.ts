import { describe, expect, it } from 'vitest'
import { initialProgress } from '../../src/game/campaign/progress'
import { HULL_CATALOG, NATIONAL_HULLS } from '../../src/game/data/hull-catalog'
import { ARMOR_WEIGHT_K, createInitialState } from '../../src/game/data/masterdata'
import { KNOTS_PER_UNIT } from '../../src/game/simulation/movement'
import { isMetricLauncher } from '../../src/game/data/gun-mount-geometry'
import type { ShipEntity } from '../../src/game/simulation/types'
import { neededResearch } from '../../src/designer/equipment-access'
import { equipmentTrees } from '../../src/designer/equipment-catalog'
import { calculateHLGStats, defaultHLGDesign, equipAuxiliary, HLG_PARTS, HLG_PART_BY_ID, hlgDesignToLoadout, hlgGridSpec, type HLGDesign } from '../../src/designer/hlg-system'
import { fastMachinery } from '../../src/designer/fast-machinery'
import { optimalOutfit } from '../../src/designer/optimal-outfit'
import { gunObstructions } from '../../src/designer/gun-obstructions'

function weapons(design: HLGDesign) {
  return design.components.filter(c => c.category === 'weapon').map(c => c.partId).sort()
}

function expectOrganized(hull: typeof HULL_CATALOG[number], design: HLGDesign) {
  const flat = { ...design, components: design.components.map(c => ({ ...c, mountHeight: 0 })) }
  const blockedCount = (layout: HLGDesign) => [...gunObstructions(hull, layout).values()].flatMap(g => g.blockers).length
  expect(blockedCount(design)).toBeLessThan(blockedCount(flat))
  if (hull.templateId === 'hull.dd.improved') {
    expect(blockedCount(design)).toBe(0)
    expect(design.components.filter(c => c.partId.includes('.gun.')).sort((a, b) => a.cell.r - b.cell.r)
      .map(c => c.mountHeight)).toEqual([0, 2, 4, 2, 0])
  }
  const { centerC, topR, lengthCells } = hlgGridSpec(hull)
  const turbine = design.components.find(c => c.category === 'turbine')!
  const bridge = design.components.find(c => c.category === 'bridge')!
  for (const { category, cell, rotation, partId, barrels, mountHeight } of design.components) {
    const type = HLG_PART_BY_ID[partId]!.type
    if (category === 'boiler') expect(cell.r).toBeLessThan(turbine.cell.r)
    if (category === 'funnel') expect(cell.r).toBeGreaterThan(bridge.cell.r)
    if (category === 'aux' || category === 'armor') continue
    if (type) {
      const aft = cell.r + .5 > topR + (lengthCells - 1) / 2
      const metric = isMetricLauncher(partId.replace('part.weapon.', ''))
      if (type === 'secondary' && Math.abs(cell.c - centerC) > hlgGridSpec(hull).beamCells * .24) {
        expect(rotation).toBe(cell.c < centerC ? 270 : 90)
      } else expect(rotation).toBe((metric ? 90 : 0) + (aft ? 180 : 0))
    }
    if (cell.c === centerC) continue
    expect(['aa', 'secondary', 'torpedo']).toContain(type)
    expect(design.components.some(other => other.partId === partId && other.barrels === barrels &&
      (other.mountHeight ?? 0) === (mountHeight ?? 0) &&
      other.cell.r === cell.r && other.cell.c + cell.c === centerC * 2)).toBe(true)
  }
}

describe('optimal outfit', () => {
  const battleship = HULL_CATALOG.find(h => h.shipType === 'battleship')!
  const destroyer = HULL_CATALOG.find(h => h.shipType === 'destroyer')!

  it.each([destroyer, battleship])('speeds up $templateId without moving weapons or bridges', hull => {
    const progress = initialProgress()
    const parts = HLG_PARTS.filter(p => p.allowedShipClasses.includes(hull.shipType) && !neededResearch(p.partId, hull.shipType, progress))
    const base = defaultHLGDesign(hull)
    const next = fastMachinery(hull, base, parts)!
    const stats = calculateHLGStats(hull, next)
    expect(stats.warnings).toEqual([])
    expect(stats.speed).toBeGreaterThan(calculateHLGStats(hull, base).speed)
    expect(stats.boilerPowerProvided).toBeGreaterThanOrEqual(stats.turbinePowerRequired + stats.auxPowerRequired)
    const retained = (d: HLGDesign) => d.components.filter(c => !['turbine', 'boiler', 'funnel'].includes(c.category))
    expect(retained(next)).toEqual(retained(base))
    expect(fastMachinery(hull, next, parts)).toBe(next)
  })

  it('fits more than one drive when extra thrust outweighs the additional mass', () => {
    const base = defaultHLGDesign(destroyer)
    const next = fastMachinery(destroyer, base, HLG_PARTS.filter(p => p.allowedShipClasses.includes('destroyer')))!
    const stats = calculateHLGStats(destroyer, next)
    const single = { ...base, components: base.components.filter(c => c.category !== 'boiler').map(c =>
      c.category === 'turbine' ? { ...c, partId: 'part.gas.5' } : c) }
    expect(stats.canDeploy).toBe(true)
    expect(stats.shaftPower).toBeGreaterThan(150)
    expect(stats.speed).toBeGreaterThan(calculateHLGStats(destroyer, single).speed)
    expect(fastMachinery(destroyer, next, HLG_PARTS.filter(p => p.allowedShipClasses.includes('destroyer')))).toBe(next)
  })

  it('refits the Japanese battleship with researched triple guns and a complete plant', () => {
    const hull = NATIONAL_HULLS.find(h => h.templateId === 'hull.national.jp.bb.1')!
    const progress = initialProgress()
    const parts = HLG_PARTS.filter(p => p.allowedShipClasses.includes(hull.shipType) && !neededResearch(p.partId, hull.shipType, progress))
    const stock = optimalOutfit(hull, defaultHLGDesign(hull), parts, 3)!.design
    const gun = 'part.weapon.weapon.gun.410mm.l30'
    expect(weapons(stock)).not.toContain(gun)
    parts.push(HLG_PART_BY_ID[gun]!)
    const { design, mode } = optimalOutfit(hull, stock, parts, 3)!
    expect(mode).toBe('aa')
    expect(design.components.filter(c => c.partId === gun && c.barrels === 3)).toHaveLength(5)
    expect(design.components.some(c => c.partId === 'part.bridge.bb')).toBe(true)
    expect(calculateHLGStats(hull, design)).toMatchObject({ canDeploy: true, defenseScheme: '集中防御' })
    expect(gunObstructions(hull, design).size).toBe(0)
    expect(fastMachinery(hull, design, parts)).toBe(design)
  })

  it('uses the latest available bridge, exhaust and steam models as one deployable set', () => {
    const progress = initialProgress()
    const upgrades = ['part.bridge.dd.front.jp.mkalpha', 'part.funnel.small.7', 'part.boiler.7', 'part.turbine.7']
    const parts = HLG_PARTS.filter(p => !neededResearch(p.partId, destroyer.shipType, progress) ||
      upgrades.includes(p.partId) || p.partId === 'part.boiler.heavy' || p.partId === 'part.turbine.heavy')
    const design = optimalOutfit(destroyer, defaultHLGDesign(destroyer), parts)!.design
    expect(calculateHLGStats(destroyer, design).canDeploy).toBe(true)
    const systems = design.components.filter(c => c.category !== 'weapon' && c.category !== 'aux').map(c => c.partId)
    expect(new Set(systems)).toEqual(new Set(upgrades))
    expect(systems.filter(id => id === 'part.funnel.small.7')).toHaveLength(2)
    const { design: alternative, mode } = optimalOutfit(destroyer, design, parts)!
    // Turn zero repeats the balanced outfit, so the planner skips to the mine plan.
    expect(mode).toBe('mine')
    expect(weapons(alternative)).not.toEqual(weapons(design))
    expect(alternative.components.map(c => c.partId)).toEqual(expect.arrayContaining(upgrades))
  })

  it.each(['gas', 'nuclear'])('fits the latest researched %s engine without redundant steam equipment', type => {
    const progress = initialProgress()
    const parts = HLG_PARTS.filter(p => !neededResearch(p.partId, battleship.shipType, progress) || p.engineType === type)
    const design = optimalOutfit(battleship, defaultHLGDesign(battleship), parts)!.design
    expect(calculateHLGStats(battleship, design).canDeploy).toBe(true)
    expect(design.components.filter(c => HLG_PART_BY_ID[c.partId]?.engineType).map(c => c.partId)).toEqual(['part.' + type + '.5'])
    expect(design.components.filter(c => c.category === 'funnel')).toHaveLength(type === 'gas' ? 1 : 0)
  })

  it.each(HULL_CATALOG.filter(h => h.shipType === 'battleship'))('staggers mirrored pulse batteries on $templateId', hull => {
    const progress = initialProgress()
    progress.equipment = ['defense-1', 'defense-2']
    const parts = HLG_PARTS.filter(p => !neededResearch(p.partId, hull.shipType, progress))
    const design = optimalOutfit(hull, defaultHLGDesign(hull), parts)!.design
    const mounts = design.components.filter(c => c.partId.endsWith('.pulse.30mm'))
    const { centerC } = hlgGridSpec(hull)
    expect(mounts).toHaveLength(4)
    expect(new Set(mounts.map(c => c.cell.r)).size).toBe(2)
    expect(new Set(mounts.map(c => Math.abs(c.cell.c - centerC))).size).toBe(2)
    expectOrganized(hull, design)
    expect(gunObstructions(hull, design).size).toBe(0)
    expect(calculateHLGStats(hull, design).canDeploy).toBe(true)
    expect(weapons(optimalOutfit(hull, design, parts)!.design)).not.toEqual(weapons(design))
  })

  it.each([destroyer, battleship])('cycles combinations and fits the newest auxiliary once on $templateId', hull => {
    const parts = HLG_PARTS.filter(p => !neededResearch(p.partId, hull.shipType, initialProgress()) ||
      p.seriesId === 'part.aux.sonar')
    const seen = new Set<string>()
    let design = defaultHLGDesign(hull)
    for (let turn = 0; turn < 5; turn++) {
      design = optimalOutfit(hull, design, parts, turn)!.design
      expect(calculateHLGStats(hull, design).canDeploy).toBe(true)
      const aux = design.components.filter(c => c.category === 'aux')
      expect(aux.map(c => c.partId).sort()).toEqual(['part.aux.acoustic', 'part.aux.radar', 'part.aux.sonar.mkgamma'])
      seen.add(weapons(design).join())
    }
    expect(seen.size).toBe(5)
  })

  it('uses researched weapons and keeps armor and auxiliary equipment', () => {
    const progress = initialProgress()
    progress.equipment = equipmentTrees.flatMap(tree => tree.nodes.map(n => n.id))
    const parts = HLG_PARTS.filter(p => !neededResearch(p.partId, battleship.shipType, progress))
    const current = equipAuxiliary(battleship, defaultHLGDesign(battleship), HLG_PART_BY_ID['part.aux.radar']!)
    current.armorPlan.belt = '10cm'
    const snapshot = structuredClone(current)
    const next = optimalOutfit(battleship, current, parts)!.design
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
      const standard = defaultHLGDesign(hull, 'starter')
      const before = calculateHLGStats(hull, standard)
      const empty = { ...standard, components: [] }
      const design = optimalOutfit(hull, empty, parts)!.design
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
      expect(weapons(optimalOutfit(hull, design, parts)!.design)).not.toEqual(weapons(design))
    })
  }
})
