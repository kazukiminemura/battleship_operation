import { expect, it, vi } from 'vitest'
import { gunObstructions } from '../../src/designer/gun-obstructions'
import { calculateHLGStats, defaultHLGDesign, designLayoutFromHLG, hlgDesignToLoadout } from '../../src/designer/hlg-system'
import { availableHulls, developNationalHull, restoreNationalHulls } from '../../src/game/campaign/hull-research'
import { developShip } from '../../src/game/campaign/ship-research'
import { initialProgress, MAX_LEVEL, researchCost } from '../../src/game/campaign/progress'
import { loadProgress, saveProgress } from '../../src/game/campaign/storage'
import { LIGHT_CRUISER_ID, PROTOTYPE_HULLS } from '../../src/game/data/default-armament'
import { ALL_HULLS, NATIONAL_HULLS, hullById } from '../../src/game/data/hull-catalog'
import { createInitialState } from '../../src/game/data/masterdata'
import { SHIP_SHAPES } from '../../src/game/data/ship-dimensions'
import { combatShipPreviewConfig } from '../../src/game/rendering/combat-ship-config'

it('unlocks each national cruiser line with its own prototype', () => {
  const light = developShip({ ...initialProgress(), credits: 10000 }, 'lightCruiser')
  const heavy = developShip(light, 'cruiser')
  const lightId = 'hull.national.jp.ca.1'
  const heavyId = 'hull.national.jp.ca.7'
  expect(availableHulls(light, 'cruiser').map(h => h.templateId)).toEqual(['hull.cruiser.light'])
  expect(developNationalHull(light, lightId).nationalHulls).toEqual([lightId])
  expect(developNationalHull(light, heavyId)).toBe(light)
  expect(restoreNationalHulls(light, [heavyId, lightId])).toEqual([lightId])
  expect(developNationalHull(heavy, heavyId).nationalHulls).toEqual([heavyId])
  expect(restoreNationalHulls(heavy, [lightId, heavyId])).toEqual([lightId, heavyId])
})

it('registers four national branches with stable dependencies and no grants on legacy saves', () => {
  expect(new Set(ALL_HULLS.map(h => h.templateId)).size).toBe(275)
  const counts: Record<string, number> = {}
  for (const h of NATIONAL_HULLS) counts[h.national.country] = (counts[h.national.country] ?? 0) + 1
  expect(counts).toEqual({ 日本型: 68, 米国型: 67, 英国型: 65, ドイツ型: 64 })
  const start = { ...initialProgress(), credits: 1000000 }
  expect(availableHulls(start, 'destroyer')).toHaveLength(1)
  const first = 'hull.national.jp.dd.1'
  const second = 'hull.national.jp.dd.2'
  expect(developNationalHull(start, second)).toBe(start)
  expect(developNationalHull(start, 'hull.national.jp.cv.1')).toBe(start)
  expect(developNationalHull(initialProgress(), first).nationalHulls).toEqual([])
  const unlocked = developNationalHull(start, first)
  expect(developNationalHull(unlocked, first)).toBe(unlocked)
  expect(availableHulls(unlocked, 'destroyer').at(-1)?.templateId).toBe(first)
  expect(restoreNationalHulls(start, ['bad', second, second])).toEqual([])
  const all = NATIONAL_HULLS.map(h => h.templateId)
  expect(restoreNationalHulls({ ...start, shipClass: 'battleship' }, [...all].reverse())).toEqual(all)
  const store = new Map()
  vi.stubGlobal('localStorage', { getItem: store.get.bind(store), setItem: store.set.bind(store) })
  try {
    const p = developNationalHull(unlocked, second)
    saveProgress(p)
    expect(loadProgress()).toEqual(p)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('charges each national hull at its displayed price within the final research budget', () => {
  const start = { ...initialProgress(), shipClass: 'battleship' as const }
  for (const { templateId, national: { cost, requires } } of NATIONAL_HULLS) {
    expect(cost).toBeGreaterThanOrEqual(300)
    expect(cost).toBeLessThan(researchCost(MAX_LEVEL - 1))
    expect(cost % 50).toBe(0)
    const short = { ...start, nationalHulls: requires ? [requires] : [], credits: cost - 1 }
    expect(developNationalHull(short, templateId)).toBe(short)
    const purchased = developNationalHull({ ...short, credits: cost }, templateId)
    expect(purchased.credits).toBe(0)
    expect(purchased.nationalHulls).toContain(templateId)
  }
})

it('launches all national designs with their own hull, armament and performance', () => {
  const kit = (design: ReturnType<typeof defaultHLGDesign>) =>
    design.components.map(c => [c.partId, c.barrels, c.mountHeight, c.weaponSlot, c.auxSlot])
  const kits = new Map([...Object.values(PROTOTYPE_HULLS), LIGHT_CRUISER_ID].map(id =>
    [id, kit(defaultHLGDesign(hullById.get(id)!))]))
  const failures: string[] = []
  for (const hull of NATIONAL_HULLS) {
    const design = defaultHLGDesign(hull)
    const reference = hull.national.family === '軽巡洋艦' ? LIGHT_CRUISER_ID : PROTOTYPE_HULLS[hull.shipType]
    expect(kit(design), hull.templateId).toEqual(kits.get(reference))
    const blocked = [...gunObstructions(hull, design).values()]
    expect(blocked.filter(entry => !entry.gun.secondary), hull.templateId).toEqual([])
    const stats = calculateHLGStats(hull, design)
    const layout = designLayoutFromHLG(hull, design)
    const loadout = hlgDesignToLoadout(hull, design)
    const ship = createInitialState(hull.shipType, 1, loadout, hull.templateId, 0, undefined, layout).entities.get('ship.player')
    if (!stats.canDeploy || !loadout.length || ship?.kind !== 'ship' || ship.hp !== hull.hp ||
      ship.maxSpeed !== hull.maxSpeed || ship.armor !== hull.armor || ship.turnRate !== hull.turnRate ||
      combatShipPreviewConfig(ship).hull !== hull || SHIP_SHAPES[hull.templateId] !== hull.shipType) {
      failures.push(hull.templateId + ' ' + stats.warnings.join('/'))
    }
  }
  expect(failures).toEqual([])
}, 90000)
