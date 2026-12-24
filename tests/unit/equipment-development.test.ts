import { describe, expect, it, vi } from 'vitest'
import { developEquipment, equipmentProjects, restoreEquipment } from '../../src/game/campaign/equipment'
import { initialProgress } from '../../src/game/campaign/progress'
import { loadProgress, saveProgress } from '../../src/game/campaign/storage'
import { neededResearch } from '../../src/designer/equipment-access'
import { equipmentTrees, isStarterPart } from '../../src/designer/equipment-catalog'
import { saveDesign, STORAGE_KEY } from '../../src/designer/data'
import { defaultHLGDesign } from '../../src/designer/hlg-system'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'

describe('equipment development', () => {
  it('rejects skipping, duplicates, invalid projects and insufficient funds', () => {
    const start = { ...initialProgress(), credits: 1400 }
    expect(developEquipment(start, 'invalid')).toBe(start)
    expect(developEquipment(start, 'missile-3')).toBe(start)
    const root = developEquipment(start, 'missile-1')
    expect(developEquipment(root, 'missile-1')).toBe(root)
    const right = developEquipment(root, 'missile-3')
    expect(right.credits).toBe(0)
    expect(developEquipment(right, 'missile-2')).toBe(right)
    expect(restoreEquipment(['missile-5', 'missile-3', 'missile-1', 'missile-4', 'missile-3', 'unknown']))
      .toEqual(['missile-1', 'missile-3', 'missile-5'])
    expect(restoreEquipment('missile-1')).toEqual([])
  })

  it('unlocks every nonstandard part for compatible classes and preserves other research', () => {
    const start = { ...initialProgress(), credits: 100000 }
    const all = equipmentProjects.reduce((p, item) => developEquipment(p, item.id), start)
    expect(all.equipment).toHaveLength(30)
    for (const tree of equipmentTrees) for (const node of tree.nodes) for (const part of node.parts) {
      for (const ship of part.allowedShipClasses) {
        if (!isStarterPart(part.partId, ship)) expect(neededResearch(part.partId, ship, start)).toContain(node.name)
        expect(neededResearch(part.partId, ship, all)).toBeUndefined()
      }
    }
    expect(neededResearch('part.weapon.weapon.gun.research.flash', 'battleship', all)).toContain('Lv.2')
  })

  it('persists funds and projects without overwriting a locked design on sortie', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key), setItem: (k: string, v: string) => store.set(k, v) })
    try {
      const p = developEquipment({ ...initialProgress(), credits: 510 }, 'defense-1')
      expect(saveProgress(p)).toBe(true)
      expect(loadProgress()).toEqual(p)
      const hull = HULL_CATALOG.find(h => h.shipType === 'battleship' && h.minStage === 1)!
      const clean = defaultHLGDesign(hull)
      const old = defaultHLGDesign(hull)
      old.components[0]!.partId = 'part.weapon.weapon.gun.laser'
      expect(saveDesign(old)).toBe(true)
      expect(saveDesign(clean, 1, 1, saved => !saved.components.some(c => neededResearch(c.partId, saved.shipClass, p)))).toBe(false)
      expect(store.get(STORAGE_KEY)).toContain('weapon.gun.laser')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
