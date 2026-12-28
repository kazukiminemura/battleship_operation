import { expect, it } from 'vitest'
import { initialProgress, outfitFleet } from '../../src/game/campaign/progress'
import { newCareer, sortieStage } from '../../src/game/campaign/career'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { WORLD_SIZE } from '../../src/game/simulation/movement'
import { courseBlocked } from '../../src/game/simulation/shore-contact'
import { deployEscorts } from '../../src/game/simulation/escorts'
import { assignment, prepareOperation, stepOperation } from '../../src/game/simulation/operations'
import { stepBonusMission } from '../../src/game/simulation/bonus-mission'
import { TICKS_PER_SECOND as TPS } from '../../src/game/simulation/ticker'
import type { ShipEntity } from '../../src/game/simulation/types'

it('moves every engagement closer to mid-map without clipping the shoreline', () => {
  for (const stage of STATIC_DATA.stages) {
    const kind = assignment(stage.stage)?.kind
    const sites = stage.patrols.map(([x, y]) => ({ x, y }))
    sites.push(stage.deployment)
    if (stage.boss) sites.push(stage.boss)
    if (stage.withdrawal) sites.push(stage.withdrawal)
    if (stage.facilityGoal || kind === 'siege') sites.push(stage.mapObstacles.find(o => o.port)!)
    if (kind === 'raid' || kind === 'siege') sites.push(stage.airfield)
    const gap = (['x', 'y'] as const).map(axis => {
      const values = sites.map(p => p[axis])
      return (Math.min(...values) + Math.max(...values) - WORLD_SIZE) / 2
    })
    const before = Math.hypot(gap[0]! - stage.origin.x, gap[1]! - stage.origin.y)
    expect(Math.hypot(...gap), stage.name).toBeLessThan(before)
    expect(Math.hypot(...gap), stage.name).toBeLessThanOrEqual(WORLD_SIZE / 8)
    for (const island of stage.mapObstacles) {
      expect(island.points!.every(p => Math.min(p.x, p.y, WORLD_SIZE - p.x, WORLD_SIZE - p.y) >= 1000)).toBe(true)
    }
  }
})

it('provides 180 shorter offshore approaches with a safe battleship course and room for nine escorts', () => {
  for (const chart of STATIC_DATA.stages) {
    const origins = new Set<string>()
    const positions = new Set<string>()
    for (const approach of ['standard', 'flank', 'direct'] as const) {
      const p = { ...initialProgress(), stage: chart.stage, unlocked: chart.stage, approach }
      const stage = sortieStage(p, p.stage)
      const patrol = createInitialState('battleship', stage)
      const state = outfitFleet(patrol, p)
      const player = state.entities.get('ship.player') as ShipEntity
      expect(player.pos).toMatchObject({ x: stage.deployment.x, y: stage.deployment.y })
      origins.add(JSON.stringify(player.pos))
      for (const point of [player.pos, ...state.entryPath!]) {
        expect(Math.min(point.x, point.y, WORLD_SIZE - point.x, WORLD_SIZE - point.y)).toBeGreaterThanOrEqual(1000)
      }
      const enemies = [...state.entities.values()].filter((e): e is ShipEntity => e.kind === 'ship' && e.team === 'enemy')
      positions.add(JSON.stringify(enemies.map(e => e.pos)))
      const nearest = Math.min(...enemies.map(e => Math.hypot(e.pos.x - player.pos.x, e.pos.y - player.pos.y)))
      const label = chart.stage + ' ' + approach
      expect(nearest, label).toBeGreaterThanOrEqual(10_000)
      const fleet = deployEscorts(state, Array(9).fill('escort-5'))
      expect(fleet.entities.size - state.entities.size, label).toBe(9)
      let pos = player.pos
      let length = 0
      for (const point of state.entryPath!) {
        const dx = point.x - pos.x, dy = point.y - pos.y
        const distance = Math.hypot(dx, dy)
        expect(courseBlocked({ ...player, pos }, Math.atan2(dy, dx), distance, state.mapObstacles), label).toBe(false)
        length += distance
        pos = { ...point, z: 0 }
      }
      expect(length, label).toBeLessThan(20_000)
      expect(state.entryPath!.at(-1)).toEqual({ x: chart.deployment.x, y: chart.deployment.y })
      const graded = patrol.entities.get(enemies[0]!.id) as ShipEntity
      const routeRate = { standard: 1, flank: .8, direct: 1.2 }[approach]
      expect(enemies[0]!.weapons[0]!.damageRate).toBeCloseTo((graded.weapons[0]!.damageRate ?? 1) * routeRate)
    }
    expect(origins.size, chart.name).toBe(3)
    expect(positions.size).toBe(1)
  }
})

it('keeps the night channel, its patrols and offshore route on the same chart', () => {
  const night = sortieStage({ ...initialProgress(), laps: 1, career: { ...newCareer(), difficulty: 'night' } }, 1)
  expect(night.deployment).toMatchObject({ x: 34_240, y: 81_860 })
  expect(night.entryPath!.at(-1)).toEqual({ x: 41_440, y: 57_860 })
  expect(night.patrols[0]).toEqual([41_440, 52_860])
  expect(night.mapObstacles.find(o => o.id === 'night.reef.0')).toMatchObject({
    x: 37_040, y: 49_860, rx: 2760, ry: 4880,
  })
})

it('directs the withdrawal after two kills to the outer sea', () => {
  const state = prepareOperation({ ...createInitialState('destroyer', 7), tick: 1 }, [])
  const enemies = [...state.entities.values()].filter((e): e is ShipEntity => e.kind === 'ship' && e.team === 'enemy')
  for (const ship of enemies.slice(0, 2)) ship.destroyed = true
  expect(stepOperation(state).operation!.target).toEqual({ x: 60_600, y: 60_800, z: 0 })
})

it('starts the convoy and optional order clocks after transit and holds the original defense station', () => {
  const start = (stage: number) => prepareOperation({
    ...createInitialState('destroyer', sortieStage(initialProgress(), stage)), tick: 1,
  }, [])
  const s = start(32)
  expect(s.entities.has('ship.transport')).toBe(false)
  expect(stepOperation(s).operation!.ticks).toBe(0)
  expect(stepBonusMission({ ...s, tick: 12 * TPS }, 'none').bonus).toBeUndefined()
  const combat = prepareOperation({ ...s, entryPath: [], tick: 1001, engagementTick: 1000 }, [])
  expect(combat.entities.has('ship.transport')).toBe(true)
  expect(stepOperation(combat).operation!.ticks).toBe(1)
  expect(stepBonusMission({ ...combat, tick: 1000 + 12 * TPS }, 'none').bonus?.kind).toBe('fuel')
  const defense = start(31)
  expect(defense.operation!.target).toMatchObject(defense.entryPath!.at(-1)!)
})
