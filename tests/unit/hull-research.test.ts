import { expect, it, vi } from 'vitest'
import { availableHulls, developHull, hullSeries } from '../../src/game/campaign/hull-research'
import { initialProgress } from '../../src/game/campaign/progress'
import { loadProgress, saveProgress } from '../../src/game/campaign/storage'
import { enlargeDesign, saveDesign, savedHullIndex } from '../../src/designer/data'
import { calculateHLGStats, defaultHLGDesign, hlgGridSpec } from '../../src/designer/hlg-system'

it('does not grant regular hulls through stage progression or allow skipped research', () => {
  const p = { ...initialProgress(), unlocked: 30, credits: 5000 }
  expect(availableHulls(p, 'destroyer')).toHaveLength(1)
  expect(availableHulls(p, 'cruiser')).toHaveLength(0)
  expect(developHull(p, 'cruiser', 2)).toBe(p)
  expect(developHull(p, 'destroyer', 3)).toBe(p)
  const low = { ...p, credits: 599 }
  expect(developHull(low, 'destroyer', 2)).toBe(low)
  expect(availableHulls({ ...p, shipClass: 'battleship' }, 'battleship').map(h => h.name)).toEqual(['戦艦 I型', '雪村'])
})

it.each(['destroyer', 'cruiser', 'battleship'] as const)('develops larger %s grids and retains fitted weapons', type => {
  const start = { ...initialProgress(), shipClass: type, credits: 6000 }
  const ii = developHull(start, type, 2)
  const iii = developHull(ii, type, 3)
  expect(developHull(ii, type, 2)).toBe(ii)
  expect(developHull(iii, type, 4)).toBe(iii)
  expect(iii.credits).toBe({ destroyer: 4200, cruiser: 2400, battleship: 0 }[type])
  expect(availableHulls(iii, type)).toEqual(hullSeries(type))
  const hulls = hullSeries(type)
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
    const p = developHull(start, 'destroyer', 2)
    saveProgress(p)
    expect(loadProgress()).toEqual(p)
    const hulls = availableHulls(p, 'destroyer')
    const dd = defaultHLGDesign(hulls[1]!)
    expect(saveDesign(dd, 1, p)).toBe(true)
    expect(saveDesign(dd, 1, p)).toBe(true)
    expect(saveDesign(defaultHLGDesign(hulls[0]!), 1, start)).toBe(false)
    expect(savedHullIndex(hulls, 1)).toBe(1)
  } finally {
    vi.unstubAllGlobals()
  }
})
