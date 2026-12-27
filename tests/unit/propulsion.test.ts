import { expect, it } from 'vitest'
import {
  calculateHLGStats, defaultHLGDesign, designLayoutFromHLG, HLG_PART_BY_ID, hlgDesignToLoadout,
} from '../../src/designer/hlg-system'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { createInitialState } from '../../src/game/data/masterdata'
import { engineSeries } from '../../src/game/data/propulsion'
import { KNOTS_PER_UNIT } from '../../src/game/simulation/movement'

const battleship = HULL_CATALOG.find(h => h.templateId === 'hull.battleship.basic')!

it('keeps every engine compatible with all three classes and preserves the old steam IDs', () => {
  expect(engineSeries.map(s => [s.key, s.models.length])).toEqual([
    ['boiler', 7], ['turbine', 7], ['gas', 5], ['nuclear', 5],
  ])
  for (const { key, models } of engineSeries) {
    if (key === 'boiler' || key === 'turbine') {
      expect(models.slice(0, 2).map(m => m.partId)).toEqual([`part.${key}.light`, `part.${key}.heavy`])
    }
    for (const model of models) {
      expect(HLG_PART_BY_ID[model.partId]).toMatchObject({
        category: key === 'boiler' ? 'boiler' : 'turbine', engineType: key,
        allowedShipClasses: ['destroyer', 'cruiser', 'battleship'],
        provides: { power: model.power }, requires: { power: model.requiredPower, funnelCapacity: model.exhaust },
      })
    }
  }
})

it('improves battleship speed with each matching boiler and steam turbine pair', () => {
  const design = defaultHLGDesign(battleship)
  design.components.find(c => c.category === 'funnel')!.partId = 'part.funnel.large'
  let previous = 0
  for (const [index, boiler] of engineSeries[0]!.models.entries()) {
    design.components.find(c => c.category === 'boiler')!.partId = boiler.partId
    design.components.find(c => c.category === 'turbine')!.partId = engineSeries[1]!.models[index]!.partId
    const stats = calculateHLGStats(battleship, design)
    expect(stats.warnings).toEqual([])
    expect(stats.speed).toBeGreaterThan(previous)
    previous = stats.speed
  }
  design.components = design.components.filter(c => c.category !== 'boiler')
  expect(calculateHLGStats(battleship, design)).toMatchObject({ speed: 0, canDeploy: false })
})

it.each(engineSeries.filter(s => s.key === 'gas' || s.key === 'nuclear'))(
  'deploys each $key engine without a boiler and carries its speed and position into battle', ({ key, models }) => {
    const design = defaultHLGDesign(battleship)
    const boiler = design.components.find(c => c.category === 'boiler')!
    const steam = design.components.find(c => c.category === 'turbine')!
    const mixed = { ...design, components: design.components.map(c => c === boiler
      ? { ...c, category: steam.category, partId: models[0]!.partId } : c) }
    const replacement = calculateHLGStats(battleship, mixed)
    expect(replacement.warnings).toEqual(key === 'nuclear' ? [] : ['蒸気タービンにはボイラーが必要です'])
    expect(replacement.canDeploy).toBe(key === 'nuclear')
    expect(replacement.speed > 0).toBe(key === 'nuclear')
    design.components = design.components.filter(c => c.category !== 'boiler' && (key === 'gas' || c.category !== 'funnel'))
    const engine = design.components.find(c => c.category === 'turbine')!
    let previous = 0
    for (const model of models) {
      engine.partId = model.partId
      const stats = calculateHLGStats(battleship, design)
      expect(stats.warnings).toEqual([])
      expect(stats.powerProvided).toBe(model.power)
      expect(stats.speed).toBeGreaterThan(previous)
      previous = stats.speed
      const layout = designLayoutFromHLG(battleship, design)
      const state = createInitialState('battleship', 1, hlgDesignToLoadout(battleship, design),
        battleship.templateId, 0, undefined, layout, stats.speed)
      const ship = state.entities.get('ship.player')
      if (ship?.kind !== 'ship') throw new Error('Missing player ship')
      expect(ship.maxSpeed * KNOTS_PER_UNIT).toBeCloseTo(stats.speed)
      expect(ship.designLayout?.structures.find(s => s.partId === model.partId)).toMatchObject({
        category: 'turbine', internal: true, mount: layout.structures.find(s => s.partId === model.partId)!.mount,
      })
    }
    if (key === 'gas') {
      design.components = design.components.filter(c => c.category !== 'funnel')
      expect(calculateHLGStats(battleship, design).warnings).toContain('排煙能力が不足しています')
    }
  },
)
