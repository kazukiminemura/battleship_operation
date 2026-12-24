import { describe, expect, it } from 'vitest'
import { equipmentByPart, equipmentTrees, isStarterPart } from '../../src/designer/equipment-catalog'
import { calculateHLGStats, defaultHLGDesign, HLG_PARTS } from '../../src/designer/hlg-system'
import { equipmentProjects } from '../../src/game/campaign/equipment'
import { researchTracks } from '../../src/game/campaign/progress'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'

describe('equipment development catalog', () => {
  it('offers each project in one nonempty node with no duplicate parts', () => {
    const nodes = equipmentTrees.flatMap(t => t.nodes)
    expect(nodes.map(n => n.id)).toEqual(equipmentProjects.map(p => p.id))
    expect(nodes.every(n => n.parts.length > 0)).toBe(true)
    expect(nodes.flatMap(n => n.parts)).toHaveLength(equipmentByPart.size)
    for (const tree of equipmentTrees) {
      for (const node of tree.nodes) {
        for (const part of node.parts) {
          expect(equipmentByPart.get(part.partId)).toEqual({ tree: tree.id, node: node.id })
        }
      }
    }
  })

  it('gates every advanced weapon, bridge and auxiliary outside the original research tracks', () => {
    const basic = ['part.bridge.dd', 'part.bridge.ca', 'part.bridge.bb', 'part.aux.radar']
    for (const part of HLG_PARTS) {
      const id = part.partId
      const original = researchTracks.some(t => t.partId === id)
      const advanced = ['weapon', 'aux', 'bridge'].includes(part.category) && !basic.includes(id) &&
        part.allowedShipClasses.some(ship => !isStarterPart(id, ship))
      expect(equipmentByPart.has(id), id).toBe(advanced && !original)
    }
  })

  it.each(HULL_CATALOG.filter(h => h.minStage === 1))('keeps $name deployable with no projects', hull => {
    const design = defaultHLGDesign(hull)
    expect(calculateHLGStats(hull, design).canDeploy).toBe(true)
    for (const { partId } of design.components) {
      expect(!equipmentByPart.has(partId) || isStarterPart(partId, hull.shipType), partId).toBe(true)
    }
    for (const id of ['gun.127mm.twin', 'aa.20mm.dd', 'torpedo.533mm.basic']) {
      expect(isStarterPart('part.weapon.weapon.' + id, hull.shipType)).toBe(true)
    }
  })

  it('restricts factory equipment to its own class until researched', () => {
    const missile = 'part.weapon.weapon.missile.antiship.dd'
    expect(isStarterPart(missile, 'destroyer')).toBe(true)
    expect(isStarterPart(missile, 'cruiser')).toBe(false)
    expect(equipmentByPart.get(missile)?.node).toBe('missile-2')
    expect(equipmentByPart.get('part.weapon.weapon.gun.laser')?.node).toBe('special-1')
    expect(equipmentByPart.get('part.weapon.weapon.gun.460mm.l65')?.node).toBe('artillery-3')
  })
})
