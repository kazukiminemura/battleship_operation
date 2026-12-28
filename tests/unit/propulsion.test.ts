import { expect, it } from 'vitest'
import { engineUpgrades, refitEngines } from '../../src/designer/engine-refit'
import { propulsionPlant, propulsionSpeed } from '../../src/designer/hlg-stats'
import {
  calculateHLGStats, defaultHLGDesign, rotateFootprint, validateHLGDesign, designLayoutFromHLG, HLG_PART_BY_ID, hlgDesignToLoadout,
} from '../../src/designer/hlg-system'
import { HULL_CATALOG, NATIONAL_HULLS } from '../../src/game/data/hull-catalog'
import { createInitialState } from '../../src/game/data/masterdata'
import { engineSeries } from '../../src/game/data/propulsion'
import { KNOTS_PER_UNIT } from '../../src/game/simulation/movement'
import { initialDesignHistory, reduceDesignHistory } from '../../src/designer/design-history'
import { spareFunnels } from '../../src/designer/funnel-stock'

const battleship = HULL_CATALOG.find(h => h.templateId === 'hull.battleship.basic')!

it('keeps the initial destroyer speed and scales the loaded Japanese battleship VIII', () => {
  const destroyer = HULL_CATALOG.find(h => h.templateId === 'hull.destroyer.basic')!
  expect(calculateHLGStats(destroyer, defaultHLGDesign(destroyer)).speed).toBeCloseTo(47.01, 2)
  const hull = NATIONAL_HULLS.find(h => h.templateId === 'hull.national.jp.bb.8')!
  function speed(reactors: number, turbines: number, weight: number) {
    const plant = propulsionPlant([
      ...Array(reactors).fill(HLG_PART_BY_ID['part.nuclear.5']),
      ...Array(turbines).fill(HLG_PART_BY_ID['part.turbine.7']),
    ])
    plant.auxPowerRequired = 28
    return propulsionSpeed(hull, plant, weight / 49900)
  }
  const compact = speed(4, 9, 16807)
  const expanded = speed(15, 33, 16807 + 11 * 1050 + 24 * 580)
  expect(compact).toBeLessThan(35)
  expect(expanded).toBeGreaterThan(55)
  expect(speed(5, 9, 16807 + 1050)).toBeLessThan(compact)
})

it('uses installed dimensions after rotation and keeps compact grades within the older footprints', () => {
  for (const series of engineSeries) {
    for (const [i, model] of series.models.entries()) {
      const part = HLG_PART_BY_ID[model.partId]!
      const size = rotateFootprint(part.footprint, part.fixedRotation ?? 0)
      expect(size).toEqual({ w: model.width, h: model.length })
      if (i >= 2) {
        expect(size.w).toBeLessThanOrEqual(series.models[i - 1]!.width)
        expect(size.h).toBeLessThanOrEqual(series.models[i - 1]!.length)
      }
    }
  }
})

it('only offers researched upgrades of the same series and leaves the original intact', () => {
  const initial = defaultHLGDesign(battleship)
  const boiler = initial.components.find(c => c.category === 'boiler')!
  const upgrade = HLG_PART_BY_ID['part.boiler.7']!
  const choices = [upgrade, HLG_PART_BY_ID['part.boiler.light']!, HLG_PART_BY_ID['part.turbine.7']!]
  expect(engineUpgrades(HLG_PART_BY_ID[boiler.partId]!, choices)).toEqual([upgrade])
  expect(engineUpgrades(upgrade, choices)).toEqual([])
  const next = refitEngines(battleship, initial, upgrade)!
  expect(validateHLGDesign(battleship, next)).toEqual([])
  expect(next.components.find(c => c.instanceId === boiler.instanceId)).toMatchObject({ partId: upgrade.partId, cell: boiler.cell })
  expect(boiler.partId).toBe('part.boiler.light')
  const destroyer = HULL_CATALOG.find(h => h.shipType === 'destroyer')!
  const crowded = defaultHLGDesign(destroyer)
  const existing = crowded.components.find(c => c.category === 'boiler')!
  crowded.components.push({ ...existing, instanceId: 'b2' }, { ...existing, instanceId: 'b3' })
  const original = structuredClone(crowded)
  expect(refitEngines(destroyer, crowded, HLG_PART_BY_ID['part.boiler.heavy']!)).toBeUndefined()
  expect(crowded).toEqual(original)
})

it('matches steam demand, charges auxiliary loads first and does not reuse reactor power', () => {
  const design = defaultHLGDesign(battleship)
  const drive = (...ids: string[]) => calculateHLGStats(battleship, {
    ...design, components: ids.map((id, i) => ({
      ...design.components[0]!, instanceId: String(i), partId: 'part.' + id, category: HLG_PART_BY_ID['part.' + id]!.category,
    })),
  })
  const boiler = 'boiler.light', turbine = 'turbine.light'
  const single = drive(boiler, turbine)
  const extraBoiler = drive(boiler, boiler, turbine)
  const limited = drive(boiler, turbine, turbine)
  const pair = drive(boiler, boiler, turbine, turbine)
  expect(single.shaftPower).toBe(45)
  expect(extraBoiler.shaftPower).toBe(single.shaftPower)
  expect(extraBoiler.speed).toBeLessThan(single.speed)
  expect(limited.shaftPower).toBeCloseTo(90 * 55 / 60)
  expect(limited.speed).toBeGreaterThan(single.speed)
  expect(pair.shaftPower).toBe(90)
  expect(pair.speed).toBeGreaterThan(limited.speed)
  expect(drive(boiler, turbine, 'aux.em-barrier').shaftPower).toBeCloseTo(45 * 20 / 30)
  expect(drive('nuclear.1', turbine).shaftPower).toBe(single.shaftPower)
  expect(drive('nuclear.1', turbine, turbine).shaftPower).toBe(pair.shaftPower)
  expect(drive('nuclear.1', turbine, 'gas.1').shaftPower).toBe(single.shaftPower + 70)
  expect(drive('nuclear.1', 'turbine.7', 'turbine.7').shaftPower).toBeCloseTo(540 * 135 / 200)
  expect(drive(boiler, 'gas.1').shaftPower).toBe(70)
  const missingSteam = drive('gas.1', turbine)
  expect(missingSteam).toMatchObject({ speed: 0, canDeploy: false })
  expect(missingSteam.warnings).toContain('蒸気タービンにはボイラーか原子炉が必要です')
})

it('keeps increasing speed above the former power cap with diminishing gains', () => {
  const pair = [HLG_PART_BY_ID['part.boiler.7']!, HLG_PART_BY_ID['part.turbine.7']!]
  const speed = (count: number) => propulsionSpeed(battleship, propulsionPlant(Array(count).fill(pair).flat()), .7)
  const first = speed(1), second = speed(2), third = speed(3)
  expect(second).toBeGreaterThan(first)
  expect(third).toBeGreaterThan(second)
  expect(third - second).toBeLessThan(second - first)
})

it('returns all funnels on a nuclear refit and reuses them without duplicating stock', () => {
  const design = defaultHLGDesign(battleship)
  const funnel = design.components.find(c => c.category === 'funnel')!
  const second = { ...funnel, instanceId: 'second-stack' }
  const stacks = [funnel, second]
  const reactor = { ...design.components.find(c => c.category === 'turbine')!, partId: 'part.nuclear.1' }
  const gas = { ...reactor, instanceId: 'gas', partId: 'part.gas.1' }
  const history = initialDesignHistory({ ...design, components: stacks })
  const mixed = reduceDesignHistory(history, { type: 'edit', update: { ...design, components: [...stacks, reactor, gas] } })
  expect(mixed.present.components).toContainEqual(funnel)
  expect(spareFunnels(mixed.present)).toEqual([])
  const pure = reduceDesignHistory(mixed, { type: 'edit', update: { ...design, components: [...stacks, reactor] } })
  expect(pure.present.components).toEqual([reactor])
  expect(spareFunnels(pure.present)).toMatchObject([{ id: funnel.partId, available: 2 }])
  const restored = initialDesignHistory(JSON.parse(JSON.stringify(pure.present)))
  const reuse = reduceDesignHistory(restored, { type: 'edit', update: prev => ({ ...prev, components: [gas, funnel] }) })
  expect(spareFunnels(reuse.present)).toMatchObject([{ available: 1 }])
  const automatic = reduceDesignHistory(reuse, { type: 'edit', update: prev => ({ ...prev, components: [reactor] }) })
  expect(spareFunnels(automatic.present)).toMatchObject([{ available: 2 }])
})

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

it.each([false, true])('requires a steam turbine for a reactor even with gas propulsion (%s)', withGas => {
  const design = defaultHLGDesign(battleship)
  const boiler = design.components.find(c => c.category === 'boiler')!
  const turbine = design.components.find(c => c.category === 'turbine')!
  boiler.partId = 'part.nuclear.1'
  boiler.category = HLG_PART_BY_ID[boiler.partId]!.category
  if (withGas) turbine.partId = 'part.gas.1'
  else design.components = design.components.filter(c => c !== turbine && c.category !== 'funnel')
  const stats = calculateHLGStats(battleship, design)
  expect(stats).toMatchObject({ canDeploy: false, shaftPower: 0, speed: 0 })
  expect(stats.warnings).toEqual(['原子炉には蒸気タービンが必要です'])
})

it.each(engineSeries.filter(s => s.key === 'gas' || s.key === 'nuclear'))(
  'deploys each $key engine without a boiler and carries its speed and position into battle', ({ key, models }) => {
    const design = defaultHLGDesign(battleship)
    const boiler = design.components.find(c => c.category === 'boiler')!
    const steam = design.components.find(c => c.category === 'turbine')!
    const engine = key === 'nuclear' ? boiler : steam
    engine.category = HLG_PART_BY_ID[models[0]!.partId]!.category
    design.components = design.components.filter(c => key === 'nuclear' ? c.category !== 'funnel' : c !== boiler)
    let previous = 0
    for (const model of models) {
      engine.partId = model.partId
      const stats = calculateHLGStats(battleship, design)
      expect(stats.warnings).toEqual([])
      if (key === 'nuclear') expect(stats).toMatchObject({ canDeploy: true, smokeRequired: 0, smokeProvided: 0 })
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
        category: engine.category, internal: true, mount: layout.structures.find(s => s.partId === model.partId)!.mount,
      })
    }
    if (key === 'gas') {
      design.components = design.components.filter(c => c.category !== 'funnel')
      expect(calculateHLGStats(battleship, design).warnings).toContain('排煙能力が不足しています')
    }
  },
)
