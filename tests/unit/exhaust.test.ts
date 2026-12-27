import { expect, it } from 'vitest'
import {
  calculateHLGStats, defaultHLGDesign, designLayoutFromHLG, findNearestValidCell,
  HLG_PART_BY_ID, hlgDesignToLoadout, makeComponent, blankDesign, hlgGridSpec, normalizeHLGDesign, validateHLGDesign,
} from '../../src/designer/hlg-system'
import { exhaustSeries } from '../../src/game/data/exhaust'
import { funnelShape } from '../../src/game/data/funnel-shape'
import { HULL_CATALOG, NATIONAL_HULLS } from '../../src/game/data/hull-catalog'
import { createInitialState } from '../../src/game/data/masterdata'
import { withTurretGeometry } from '../../src/game/rendering/turret-geometry'
import type { ShipEntity } from '../../src/game/simulation/types'

const light = HULL_CATALOG.find(h => h.templateId === 'hull.cruiser.light')!
const hull = HULL_CATALOG.find(h => h.templateId === 'hull.battleship.basic')!

it('limits every small funnel to destroyers and light cruisers and restores older heavy hulls', () => {
  const small = HLG_PART_BY_ID['part.funnel.small']!
  for (const ship of [light, hull, ...NATIONAL_HULLS.filter(h => /^hull.national.jp.\w+\.1$/.test(h.templateId))]) {
    const design = defaultHLGDesign(ship)
    const funnel = design.components.find(c => c.category === 'funnel')!
    const allowed = ship === light || ship.shipType === 'destroyer' || ship.national?.family === '軽巡洋艦'
    expect(funnelShape(funnel.partId)?.size).toBe(allowed ? 'small' : 'large')
    const empty = blankDesign(ship)
    expect(!!findNearestValidCell(ship, empty, small, funnel.cell)).toBe(allowed)
    if (allowed) continue
    funnel.partId = small.partId
    expect(validateHLGDesign(ship, design).join()).toContain('搭載できません')
    const restored = normalizeHLGDesign(ship, design)
    expect(restored.components.find(c => c.category === 'funnel')?.partId).toBe('part.funnel.large')
    expect(calculateHLGStats(ship, restored).canDeploy).toBe(true)
    expect(normalizeHLGDesign(ship, restored)).toEqual(restored)
  }
})

it('keeps the legacy funnel grade and clears an adjacent gun after a larger refit', () => {
  const dd = HULL_CATALOG.find(h => h.templateId === 'hull.destroyer.basic')!
  const grid = hlgGridSpec(dd)
  const middle = { c: grid.centerC, r: Math.floor(grid.rows / 2) }
  const funnel = makeComponent(HLG_PART_BY_ID['part.funnel.small.7']!, middle, 0)
  const gun = makeComponent(HLG_PART_BY_ID['part.weapon.weapon.aa.heavy']!, { ...middle, r: middle.r - 4 }, 0, 3)
  const saved = { ...blankDesign(dd), components: [funnel, gun] }
  expect(validateHLGDesign(dd, saved).length).toBeGreaterThan(0)
  const restored = normalizeHLGDesign(dd, saved)
  expect(validateHLGDesign(dd, restored)).toEqual([])
  expect(restored.components[0]?.partId).toBe(funnel.partId)
  expect(restored.components[1]).toEqual(gun)
  expect(normalizeHLGDesign(dd, restored)).toEqual(restored)
})

it.each(exhaustSeries)('improves $name exhaust per tonne across seven wartime fits', ({ key, models, country }) => {
  expect(models).toHaveLength(7)
  expect(models[0]).toMatchObject(key === 'small' ? { weight: 90, exhaust: 35 } : { weight: 220, exhaust: 75 })
  if (country === 'jp') expect(models[0]!.partId).toBe('part.funnel.' + key)
  const sizes = new Set<string>()
  const forms = new Set<string>()
  const hull = key === 'small' ? light : HULL_CATALOG.find(h => h.templateId === 'hull.battleship.basic')!
  const design = defaultHLGDesign(hull)
  let efficiency = 0
  for (const model of models) {
    const part = HLG_PART_BY_ID[model.partId]!
    const shape = funnelShape(model.partId)!
    expect(shape).toMatchObject({ country, size: key, footprint: part.footprint })
    sizes.add(JSON.stringify(part.footprint))
    forms.add(JSON.stringify(shape.rings))
    expect(part.provides!.smokeExhaust! / part.weight).toBeGreaterThan(efficiency)
    efficiency = model.exhaust / model.weight
    design.components.find(c => c.category === 'funnel')!.partId = model.partId
    const stats = calculateHLGStats(hull, design)
    expect(stats.smokeProvided).toBe(model.exhaust)
    expect(stats.canDeploy, stats.warnings.join(', ')).toBe(true)
  }
  expect(sizes.size).toBeGreaterThan(1)
  expect(forms.size).toBe(7)
})

it('allows two light boilers to deploy at exactly 50 exhaust capacity', () => {
  const hull = light
  const design = defaultHLGDesign(hull)
  const boiler = design.components.find(c => c.category === 'boiler')!
  const part = HLG_PART_BY_ID[boiler.partId]!
  const cell = findNearestValidCell(hull, design, part, boiler.cell, 0)!
  design.components.push(makeComponent(part, cell, 0))
  const funnel = design.components.find(c => c.category === 'funnel')!
  funnel.partId = 'part.funnel.small.3'
  expect(calculateHLGStats(hull, design)).toMatchObject({
    smokeProvided: 45, smokeRequired: 50, canDeploy: false, warnings: ['排煙能力が不足しています'],
  })
  funnel.partId = 'part.funnel.small.4'
  expect(calculateHLGStats(hull, design)).toMatchObject({ smokeProvided: 50, smokeRequired: 50, canDeploy: true })
})

it.each(['small', 'large'])('excludes prototype guns from the %s funnel at mark VII in battle', key => {
  const design = defaultHLGDesign(hull)
  // Isolate the funnel contribution from the prototype bridge's 14 mounts.
  design.components.find(c => c.category === 'bridge')!.partId = 'part.bridge.dd'
  design.components.find(c => c.category === 'funnel')!.partId = 'part.funnel.' + key + '.7'
  const layout = designLayoutFromHLG(hull, design)
  const state = createInitialState(hull.shipType, 1, hlgDesignToLoadout(hull, design), hull.templateId, 0, undefined, layout)
  const player = withTurretGeometry(state).entities.get('ship.player') as ShipEntity
  expect(player.gallery).toHaveLength(0)
  expect(calculateHLGStats(hull, design).galleryPower).toBe(0)
})
