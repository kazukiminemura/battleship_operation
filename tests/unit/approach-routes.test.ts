import { expect, it } from 'vitest'
import { initialProgress, outfitFleet } from '../../src/game/campaign/progress'
import { sortieStage } from '../../src/game/campaign/career'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { WORLD_SIZE } from '../../src/game/simulation/movement'
import { prepareOperation, stepOperation } from '../../src/game/simulation/operations'
import { stepBonusMission } from '../../src/game/simulation/bonus-mission'
import { TICKS_PER_SECOND as TPS } from '../../src/game/simulation/ticker'
import type { ShipEntity } from '../../src/game/simulation/types'

it('places all 180 starts offshore, over 5 km from enemy ships, with consistent enemy positions', () => {
  for (const chart of STATIC_DATA.stages) {
    const origins = new Set<string>()
    const positions = new Set<string>()
    for (const approach of ['standard', 'flank', 'direct'] as const) {
      const p = { ...initialProgress(), stage: chart.stage, unlocked: chart.stage, approach }
      const stage = sortieStage(p, p.stage)
      const state = outfitFleet(createInitialState('battleship', stage), p)
      const player = state.entities.get('ship.player') as ShipEntity
      expect(player.pos).toMatchObject({ x: stage.deployment.x, y: stage.deployment.y })
      origins.add(JSON.stringify(player.pos))
      for (const point of [player.pos, ...state.entryPath!]) {
        expect(Math.min(point.x, point.y, WORLD_SIZE - point.x, WORLD_SIZE - point.y)).toBeGreaterThan(0)
      }
      const enemies = [...state.entities.values()].filter((e): e is ShipEntity => e.kind === 'ship' && e.team === 'enemy')
      positions.add(JSON.stringify(enemies.map(e => e.pos)))
      const nearest = Math.min(...enemies.map(e => Math.hypot(e.pos.x - player.pos.x, e.pos.y - player.pos.y)))
      expect(nearest, chart.name + approach).toBeGreaterThan(5000)
      expect(enemies[0]!.weapons[0]!.damageRate).toBe({ standard: 1, flank: .8, direct: 1.2 }[approach])
    }
    expect(origins.size, chart.name).toBe(3)
    expect(positions.size).toBe(1)
  }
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
