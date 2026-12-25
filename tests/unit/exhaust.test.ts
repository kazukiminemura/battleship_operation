import { expect, it } from 'vitest'
import {
  calculateHLGStats, defaultHLGDesign, designLayoutFromHLG, findNearestValidCell,
  HLG_PART_BY_ID, hlgDesignToLoadout, makeComponent,
} from '../../src/designer/hlg-system'
import { exhaustSeries } from '../../src/game/data/exhaust'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { createInitialState } from '../../src/game/data/masterdata'
import { withTurretGeometry } from '../../src/game/rendering/turret-geometry'
import type { ShipEntity } from '../../src/game/simulation/types'

const hull = HULL_CATALOG.find(h => h.templateId === 'hull.battleship.basic')!

it.each(exhaustSeries)('improves $name exhaust per tonne through seven interchangeable marks', ({ key, models }) => {
  expect(models).toHaveLength(7)
  expect(models[0]).toMatchObject(key === 'small'
    ? { partId: 'part.funnel.small', weight: 90, exhaust: 35 }
    : { partId: 'part.funnel.large', weight: 220, exhaust: 75 })
  let efficiency = 0
  for (const model of models) {
    const part = HLG_PART_BY_ID[model.partId]!
    expect(part.footprint).toEqual(HLG_PART_BY_ID[models[0]!.partId]!.footprint)
    expect(part.provides!.smokeExhaust! / part.weight).toBeGreaterThan(efficiency)
    efficiency = model.exhaust / model.weight
    const design = defaultHLGDesign(hull)
    design.components.find(c => c.category === 'funnel')!.partId = model.partId
    const stats = calculateHLGStats(hull, design)
    expect(stats.smokeProvided).toBe(model.exhaust)
    expect(stats.canDeploy, stats.warnings.join(', ')).toBe(true)
  }
})

it('allows two light boilers to deploy at exactly 50 exhaust capacity', () => {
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

it.each(['small', 'large'])('retains the %s funnel gallery configuration at mark VII in battle', key => {
  const design = defaultHLGDesign(hull)
  design.components.find(c => c.category === 'funnel')!.partId = 'part.funnel.' + key + '.7'
  const layout = designLayoutFromHLG(hull, design)
  const state = createInitialState(hull.shipType, 1, hlgDesignToLoadout(hull, design), hull.templateId, 0, undefined, layout)
  const player = withTurretGeometry(state).entities.get('ship.player') as ShipEntity
  expect(player.gallery).toHaveLength(key === 'large' ? 18 : 0)
  expect(calculateHLGStats(hull, design).galleryPower).toBe(key === 'large' ? 96 : 0)
})
