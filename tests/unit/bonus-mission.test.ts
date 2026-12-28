import { expect, it } from 'vitest'
import { initialProgress, settleMission } from '../../src/game/campaign/progress'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { stepBonusMission } from '../../src/game/simulation/bonus-mission'
import { combatStep } from '../../src/game/simulation/combat'
import { createRngStreams } from '../../src/game/simulation/random'
import { TICKS_PER_SECOND } from '../../src/game/simulation/ticker'
import type { CombatState, ShipEntity } from '../../src/game/simulation/types'

function enemies(s: CombatState) {
  return [...s.entities.values()].filter((e): e is ShipEntity => e.kind === 'ship' && e.team === 'enemy')
}

it('issues a recovery order at a real wreck and pays exactly once on victory', () => {
  const s = createInitialState()
  const wreck = enemies(s)[0]!
  wreck.destroyed = true
  s.tick = 10
  s.eventLog.push({ type: 'entity.destroyed', targetId: wreck.id, tick: 10 })
  const assigned = stepBonusMission(s, 'none')
  expect(assigned.bonus).toMatchObject({ status: 'active', kind: 'recover', target: wreck.pos })
  const flagship = assigned.entities.get('ship.player') as ShipEntity
  flagship.pos = { ...wreck.pos }
  const done = stepBonusMission(assigned, 'none')
  expect(done.bonus?.status).toBe('complete')
  expect(done.eventLog.filter(e => e.type === 'objective.completed')).toHaveLength(1)
  expect(stepBonusMission(done, 'none')).toBe(done)
  const win = { ...done, missionResult: 'completed' as const }
  const payout = settleMission(initialProgress(), win)!
  expect(payout.reward).toMatchObject({ bonus: 450, credits: 950 })
  expect(settleMission(payout.progress, win)).toBeUndefined()
  expect(settleMission(initialProgress(), { ...done, missionResult: 'failed' })!.reward.bonus).toBe(0)
})

it('marks the first enemy sunk in event order when one salvo sinks several ships', () => {
  const s = createInitialState()
  const ships = enemies(s)
  s.tick = 10
  for (const wreck of [ships[1]!, ships[0]!]) {
    wreck.destroyed = true
    wreck.hp = 0
    s.eventLog.push({ type: 'entity.destroyed', targetId: wreck.id, tick: s.tick })
  }
  expect(stepBonusMission(s, 'none').bonus?.target).toEqual(ships[1]!.pos)
})

it('counts only subsequent sinkings, including the deadline, and expiration does not end combat', () => {
  const s = createInitialState('destroyer', 2)
  enemies(s)[0]!.destroyed = true
  s.tick = 12 * TICKS_PER_SECOND
  const assigned = stepBonusMission(s, 'none')
  expect(assigned.bonus).toMatchObject({ kind: 'intercept', progress: 0, required: 2 })
  for (const ship of enemies(s).slice(1, 3)) ship.destroyed = true
  assigned.tick = assigned.bonus!.deadline
  expect(stepBonusMission(assigned, 'completed').bonus?.status).toBe('complete')
  assigned.tick++
  const late = stepBonusMission(assigned, 'none')
  expect(late.bonus?.status).toBe('expired')
  expect(late.missionResult).toBe('none')
})

it.each([[3, 'airfield', 1], [4, 'fuel', 5]] as const)('marks live targets and resolves the order in combat on stage %i', (stage, kind, required) => {
  const s = createInitialState('battleship', stage)
  const rng = createRngStreams(42)
  s.tick = 12 * TICKS_PER_SECOND - 1
  let next = combatStep(s, [], rng, STATIC_DATA)
  expect(next.bonus).toMatchObject({ kind, required, status: 'active' })
  for (let i = 0; i < required; i++) {
    const site = [...next.entities.values()].find(e => e.kind === 'building' && e.pos === next.bonus?.target)
    if (site?.kind !== 'building') throw Error('Missing site')
    site.destroyed = true
    next = combatStep(next, [], rng, STATIC_DATA)
  }
  expect(next.bonus?.status).toBe('complete')
  expect(next.missionResult).toBe('none')
})
