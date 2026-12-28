import { systemRatings } from '../../src/game/data/system-ratings'
import { expect, it } from 'vitest'
import { masteryGoal, masteryReward } from '../../src/game/campaign/mastery'
import { initialProgress, outfitFleet, relics, settleMission } from '../../src/game/campaign/progress'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { stepBonusMission } from '../../src/game/simulation/bonus-mission'
import { combatStep } from '../../src/game/simulation/combat'
import { TRANSPORT_ID } from '../../src/game/simulation/escorts'
import { fireAdvice } from '../../src/game/simulation/fire-survey'
import { prepareOperation } from '../../src/game/simulation/operations'
import { createRngStreams } from '../../src/game/simulation/random'
import { TICKS_PER_SECOND } from '../../src/game/simulation/ticker'
import type { ShipEntity } from '../../src/game/simulation/types'

it('counts each ready torpedo slot once per tick and distinguishes range, arc and reload', () => {
  const rng = createRngStreams(42)
  const start = createInitialState()
  const player = start.entities.get('ship.player') as ShipEntity
  // Track a large ship beyond the torpedo's 15 km limit.
  player.systems = systemRatings([{ partId: 'part.aux.radar.mk5' }])
  player.autoPilot = false
  player.angle = 0
  player.weapons = [{
    id: 'weapon.torpedo.610mm.dd', type: 'torpedo', name: '重魚雷', ammo: 2, maxAmmo: 2,
    cooldownTick: 0, autoFire: true, firingArc: { center: Math.PI, width: 1 },
  }]
  const target = start.entities.get('ship.enemy.boat.01') as ShipEntity
  target.templateId = 'hull.enemy.battleship'
  target.pos = { ...player.pos, x: player.pos.x + 16000 }
  start.entities = new Map([[player.id, player], [target.id, target]])
  const far = combatStep(start, [], rng, STATIC_DATA)
  expect(far.metrics.fireSurvey?.[0]).toEqual({ range: 1, arc: 0 })
  expect(start.metrics.fireSurvey).toBeUndefined()
  const enemy = far.entities.get(target.id) as ShipEntity
  enemy.pos = { ...player.pos, x: player.pos.x + 800 }
  let near = far
  for (let i = 0; i < TICKS_PER_SECOND; i++) near = combatStep(near, [], rng, STATIC_DATA)
  expect(fireAdvice(near)).toContain('射角外1.0秒')
  expect(far.metrics.fireSurvey?.[0]).toEqual({ range: 1, arc: 0 })
  const ship = near.entities.get('ship.player') as ShipEntity
  expect(fireAdvice(near)).toContain('#1 重魚雷')
  ship.weapons[0]!.instanceId = 'slot.7'
  expect(fireAdvice(near)).toContain('#8 重魚雷')
  ship.weapons[0]!.cooldownTick = 10
  expect(combatStep(near, [], rng, STATIC_DATA).metrics.fireSurvey).toEqual(near.metrics.fireSurvey)
})

it('rewards actual escort completion at the 80% boundary, never alternate victory or defeat', () => {
  const state = prepareOperation({ ...createInitialState('cruiser', 5), tick: 1 }, [])
  const p = { ...initialProgress(), stage: 5, unlocked: 5 }
  const cargo = state.entities.get(TRANSPORT_ID) as ShipEntity
  cargo.hp = cargo.maxHp * .8
  state.missionResult = 'completed'
  const alternate = settleMission(p, state)!
  expect(alternate.reward.mastery).toBe(0)
  state.operation!.outcome = 'completed'
  const success = settleMission(p, state)!
  expect(success.reward.mastery).toBe(400)
  expect(success.progress.credits - alternate.progress.credits).toBe(400)
  expect(masteryReward({ ...state, missionResult: 'failed' })).toBe(0)
  cargo.hp--
  expect(masteryReward(state)).toBe(0)
})

it('publishes 60 mastery conditions and issues optional orders on the return voyage', () => {
  for (let i = 1; i <= 60; i++) expect(masteryGoal(i)).toBeTruthy()
  expect(masteryGoal(99)).toBe('')
  const state = createInitialState('battleship', 60)
  state.tick = TICKS_PER_SECOND * 12
  expect(stepBonusMission(state, 'none').bonus?.kind).toBe('fuel')
})

it.each([[40, 'storm-radar'], [50, 'deep-keel'], [60, 'ocean-reactor']] as const)(
  'equips the last missing boss reward at stage %i', (stage, item) => {
    const owned = relics.map(r => r.id).filter(id => id !== item)
    const p = { ...initialProgress(), stage, unlocked: stage, owned }
    const state = createInitialState('battleship', stage)
    const boss = state.entities.get('ship.enemy.boss.dreadnought') as ShipEntity
    boss.destroyed = true
    const { progress } = settleMission(p, { ...state, missionResult: 'completed' })!
    expect(progress.owned).toContain(item)
    const next = createInitialState('battleship', progress.stage)
    const equipped = outfitFleet(next, { ...progress, equipped: item })
    const ship = equipped.entities.get('ship.player') as ShipEntity
    const base = next.entities.get('ship.player') as ShipEntity
    if (stage === 50) expect(ship.hp).toBe(Math.round(base.hp * 1.4))
    else expect(ship.weapons[0]!.reloadRate).toBeGreaterThanOrEqual(1.3)
  })
