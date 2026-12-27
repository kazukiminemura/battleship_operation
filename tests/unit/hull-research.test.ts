import { expect, it, vi } from 'vitest'
import { availableHulls, prototypeHull } from '../../src/game/campaign/hull-research'
import { initialProgress } from '../../src/game/campaign/progress'
import { loadProgress, saveProgress } from '../../src/game/campaign/storage'
import { enlargeDesign, saveDesign, savedHullIndex } from '../../src/designer/data'
import { calculateHLGStats, defaultHLGDesign, hlgGridSpec } from '../../src/designer/hlg-system'

it('keeps unreached ship classes locked and preserves the Yukimura reward', () => {
  const p = { ...initialProgress(), unlocked: 30, credits: 5000 }
  expect(availableHulls(p, 'cruiser')).toEqual([])
  expect(availableHulls({ ...p, shipClass: 'battleship' }, 'battleship').map(h => h.name)).toEqual(['戦艦 原型', '雪村'])
})

it.each(['destroyer', 'cruiser', 'battleship'] as const)('provides the %s prototypes and preserves legacy designs', type => {
  const start = { ...initialProgress(), shipClass: type }
  const prototype = prototypeHull(type)
  expect(prototype.name).toMatch(/ 原型$/)
  expect(availableHulls(start, type)).toEqual(type === 'cruiser' ? [prototype, prototypeHull('lightCruiser')] : [prototype])
  const hulls = availableHulls({ ...start, hullLevels: { ...start.hullLevels, [type]: 3 } }, type)
  expect(hulls.slice(0, 3).map(h => h.name)).toEqual([prototype.name, expect.stringMatching(/ II型（旧式）$/), expect.stringMatching(/ III型（旧式）$/)])
  let design = defaultHLGDesign(hulls[0]!)
  for (const i of [1, 2]) {
    const from = hulls[i - 1]!, to = hulls[i]!
    expect(hlgGridSpec(to).lengthCells).toBeGreaterThan(hlgGridSpec(from).lengthCells)
    expect(hlgGridSpec(to).beamCells).toBeGreaterThan(hlgGridSpec(from).beamCells)
    const next = enlargeDesign(from, to, design)!
    expect(next).not.toBeNull()
    expect(next.components.map(c => c.partId)).toEqual(design.components.map(c => c.partId))
    const stats = calculateHLGStats(to, next)
    expect(stats.canDeploy).toBe(true)
    expect(stats.maxWeight).toBeGreaterThan(calculateHLGStats(from, design).maxWeight)
    design = next
  }
})

it('migrates only previously earned hulls, persists purchases and protects locked slots', () => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k), setItem: (k: string, v: string) => store.set(k, v) })
  try {
    store.set('battleship-campaign-v1', JSON.stringify({ unlocked: 7, shipClass: 'cruiser' }))
    expect(loadProgress().hullLevels).toEqual({ destroyer: 3, cruiser: 2, battleship: 1 })
    const start = { ...initialProgress(), credits: 600 }
    const p = { ...start, hullLevels: { ...start.hullLevels, destroyer: 2 } }
    saveProgress(p)
    expect(loadProgress()).toEqual(p)
    const hulls = availableHulls(p, 'destroyer')
    expect(hulls).toHaveLength(2)
    const dd = defaultHLGDesign(hulls[1]!)
    expect(saveDesign(dd, 1, p)).toBe(true)
    expect(saveDesign(dd, 1, p)).toBe(true)
    expect(saveDesign(defaultHLGDesign(hulls[0]!), 1, start)).toBe(false)
    expect(savedHullIndex(hulls, 1)).toBe(1)
  } finally {
    vi.unstubAllGlobals()
  }
})
