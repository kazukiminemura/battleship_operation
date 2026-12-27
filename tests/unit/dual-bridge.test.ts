import { expect, it } from 'vitest'
import { prototypeHull } from '../../src/game/campaign/hull-research'
import { initialProgress } from '../../src/game/campaign/progress'
import { neededResearch } from '../../src/designer/equipment-access'
import {
  calculateHLGStats, canPlaceHLGPart, defaultHLGDesign, designLayoutFromHLG, findNearestValidCell,
  HLG_PART_BY_ID, makeComponent, modelRestriction, normalizeHLGDesign, towerMountFromHLG, validateHLGDesign,
} from '../../src/designer/hlg-system'

it.each([['cruiser', 'ca'], ['battleship', 'bb']] as const)(
  'fits a large bridge and a developed front/rear pair on the standard %s without removing weapons',
  (type, code) => {
    const hull = prototypeHull(type)
    const original = defaultHLGDesign(hull)
    const starter = original.components.find(c => c.category === 'bridge')!
    const others = original.components.filter(c => c !== starter)
    const large = HLG_PART_BY_ID['part.bridge.ca']!
    expect(neededResearch(large.partId, type, initialProgress())).toBeUndefined()
    expect(canPlaceHLGPart(hull, { ...original, components: others }, large, starter.cell, 0)).toBe(true)
    const front = HLG_PART_BY_ID['part.bridge.' + code + '.front.jp']!
    const rear = HLG_PART_BY_ID['part.bridge.' + code + '.rear.jp']!
    const withFront = { ...original, components: [...others, makeComponent(front, starter.cell, 0)] }
    expect(modelRestriction(withFront, rear)).toBeUndefined()
    expect(canPlaceHLGPart(hull, withFront, rear, starter.cell, 0)).toBe(false)
    const aft = findNearestValidCell(hull, withFront, rear, starter.cell, 0)
    expect(aft?.r).toBeGreaterThan(starter.cell.r)
    // Load the rear first so component order cannot choose the aft mast as the main bridge.
    const pair = { ...withFront, components: [makeComponent(rear, aft!, 0), ...withFront.components] }
    const restored = normalizeHLGDesign(hull, pair)
    expect(validateHLGDesign(hull, restored)).toEqual([])
    expect(calculateHLGStats(hull, restored).canDeploy).toBe(true)
    expect(towerMountFromHLG(hull, restored)).toEqual(towerMountFromHLG(hull, withFront))
    const structures = designLayoutFromHLG(hull, restored).structures.filter(s => s.category === 'bridge')
    expect(structures.map(s => s.partId)).toEqual([rear.partId, front.partId])
  },
)
