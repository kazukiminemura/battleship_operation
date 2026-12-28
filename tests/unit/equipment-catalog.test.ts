import { describe, expect, it } from 'vitest'
import { equipmentByPart, equipmentTrees, isStarterPart } from '../../src/designer/equipment-catalog'
import { calculateHLGStats, defaultHLGDesign, HLG_PARTS } from '../../src/designer/hlg-system'
import { equipmentProjects } from '../../src/game/campaign/equipment'
import { designResearchLocks, neededResearch } from '../../src/designer/equipment-access'
import { initialProgress, researchTracks } from '../../src/game/campaign/progress'
import { HULL_CATALOG, hullById } from '../../src/game/data/hull-catalog'
import { rocketDepth, starterDepth, starterMine } from '../../src/game/data/weapon-branches'

describe('equipment development catalog', () => {
  it('maps each part to exactly one nonempty reward per part', () => {
    const nodes = equipmentTrees.flatMap(t => t.nodes)
    expect(nodes).toHaveLength(33)
    expect(nodes.map(n => n.id).sort()).toEqual(equipmentProjects.map(p => p.id).sort())
    expect(nodes.flatMap(n => n.parts)).toHaveLength(equipmentByPart.size)
    for (const tree of equipmentTrees) {
      for (const node of tree.nodes) {
        const legacyIds = node.id === 'missile-3' ? ['missile-3.1', 'missile-3.2', 'missile-3.3', 'missile-5.2']
          : node.id === 'missile-5' ? ['missile-5.1', 'missile-5.3'] : null
        expect(node.rewards).toHaveLength(legacyIds?.length ?? (node.id === 'artillery-4' ? 8 : node.id === 'engine-1' ? 4 : node.id === 'engine-2' ? 8 : 3))
        expect(node.rewards.map(r => r.id)).toEqual(legacyIds ?? node.rewards.map((_, i) => node.id + '.' + (i + 1)))
        expect(node.parts).toEqual(node.rewards.flatMap(r => r.parts))
        for (const reward of node.rewards) {
          expect(reward.name.trim()).not.toBe('')
          expect(reward.parts.length).toBeGreaterThan(0)
          const ids = reward.levels.flatMap(level => level.partIds)
          expect(ids).toHaveLength(new Set(ids).size)
          expect(new Set(reward.parts.map(p => p.partId))).toEqual(new Set(ids))
          expect(reward.cost).toBe(reward.levels[0]!.cost)
          for (const [index, level] of reward.levels.entries()) {
            const suffix = tree.id !== 'artillery' ? index + 1 : node.id === 'artillery-4' ? 'length' : 'bore'
            const bridge = reward.id === 'systems-1.2' || reward.id === 'systems-1.3'
            expect(level.id).toBe(tree.id !== 'artillery' ? level.partIds[0] : reward.id + '@' + suffix)
            expect(level.mark.trim()).not.toBe('')
            expect(level.partIds.length).toBeGreaterThan(0)
            if (level.id === 'artillery-1.1@bore' || isStarterPart(level.id, 'destroyer')) expect(level.cost).toBe(0)
            else expect(level.cost).toBeGreaterThan(0)
            if (tree.id !== 'artillery' && tree.id !== 'systems') {
              expect(level.mark).toMatch(/^[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]$/)
              if ([starterMine, starterDepth, rocketDepth].includes(level.id) || (['machinegun', 'engine'].includes(tree.id) && index === 0)) expect(level.requires).toBeNull()
              else expect(level.requires).toBeTruthy()
            } else if (bridge && level.mark === '1') {
              expect(level.requires).toBe(reward.id === 'systems-1.2' ? null : level.id.replace('.rear.', '.front.'))
            } else if (tree.id === 'systems' && level.cost === 0) {
              expect(level.requires).toBeNull()
            } else if (tree.id === 'systems' && (level.mark === '1' || level.mark === '標準' || level.id === 'part.aux.mystery')) {
              expect(level.requires).toBeTruthy()
            } else if (index > 0) expect(level.requires).toBe(reward.levels[index - 1]!.id)
            for (const partId of level.partIds) {
              expect(equipmentByPart.get(partId)).toEqual({ tree: tree.id, node: node.id, reward: reward.id, level: level.id })
            }
          }
        }
      }
    }
  })

  it('gates every advanced weapon, bridge and auxiliary outside the original research tracks', () => {
    const basic = ['part.bridge.dd', 'part.bridge.ca', 'part.bridge.bb', 'part.aux.radar']
    for (const part of HLG_PARTS) {
      const id = part.partId
      if (id === 'part.aux.acoustic' || id === 'part.aux.radar') {
        expect(equipmentByPart.has(id)).toBe(true)
        expect(isStarterPart(id, 'destroyer')).toBe(true)
        continue
      }
      if (id === starterDepth) {
        expect(equipmentByPart.get(id)?.tree).toBe('asw')
        continue
      }
      if (id === starterMine) {
        expect(equipmentByPart.get(id)?.tree).toBe('torpedo')
        continue
      }
      if (id === 'part.weapon.weapon.gun.100mm.l30' || id === 'part.weapon.weapon.gun.127mm.l30') {
        // The starter remains the reference model for the shared 30-caliber root.
        expect(equipmentByPart.get(id)?.level).toBe('artillery-1.1@bore')
        continue
      }
      if (['boiler', 'turbine', 'funnel'].includes(part.category)) {
        expect(equipmentByPart.get(id)?.tree, id).toBe('engine')
        continue
      }
      const original = researchTracks.some(t => t.partId === id)
      const advanced = ['weapon', 'aux', 'bridge'].includes(part.category) && !basic.includes(id) &&
        part.allowedShipClasses.some(ship => !isStarterPart(id, ship))
      expect(equipmentByPart.has(id), id).toBe(advanced && !original)
    }
  })

  const factoryHulls = [
    ...HULL_CATALOG.filter(h => h.minStage === 1),
    ...['hull.ca.elite', 'hull.bb.fast', 'hull.national.jp.ca.1', 'hull.national.jp.ca.7', 'hull.national.jp.bb.1']
      .map(id => hullById.get(id)!),
  ]
  it.each(factoryHulls)('keeps $name deployable with no projects', hull => {
    const design = defaultHLGDesign(hull)
    expect(calculateHLGStats(hull, design).canDeploy).toBe(true)
    const progress = initialProgress()
    expect(designResearchLocks(design, progress)).toEqual([])
    const main = design.components.find(c => c.partId.startsWith('part.weapon.weapon.gun.'))!
    if (hull.shipType === 'destroyer') {
      for (const { partId } of design.components) {
        expect(!equipmentByPart.has(partId) || isStarterPart(partId, hull.shipType), partId).toBe(true)
      }
    } else {
      expect(isStarterPart(main.partId, hull.shipType)).toBe(false)
      expect(neededResearch(main.partId, hull.shipType, progress)).toBeDefined()
      const extra = { ...main, instanceId: 'extra' }
      const duplicate = { ...design, components: [...design.components, extra] }
      expect(designResearchLocks(duplicate, progress, design).map(lock => lock.id)).toEqual([main.partId])
      const expanded = structuredClone(design)
      expanded.components.find(c => c.instanceId === main.instanceId)!.barrels = main.barrels! + 1
      expect(designResearchLocks(expanded, progress, design).map(lock => lock.id)).toEqual([main.partId])
    }
    for (const id of ['gun.100mm.l30', 'gun.127mm.l30', 'aa.20mm.dd', 'torpedo.533mm.basic']) {
      expect(isStarterPart('part.weapon.weapon.' + id, hull.shipType)).toBe(true)
    }
  })

  it('requires missile development even on the original class', () => {
    const missile = 'part.weapon.weapon.missile.antiship.dd'
    expect(isStarterPart(missile, 'destroyer')).toBe(false)
    expect(isStarterPart(missile, 'cruiser')).toBe(false)
    expect(equipmentByPart.get(missile)?.node).toBe('missile-2')
    expect(equipmentByPart.get('part.weapon.weapon.gun.laser')?.node).toBe('special-1')
    expect(equipmentByPart.get('part.weapon.weapon.gun.460mm.l65')?.reward).toBe('artillery-4.7')
  })
})
