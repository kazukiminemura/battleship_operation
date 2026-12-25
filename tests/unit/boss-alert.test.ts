import { expect, it } from 'vitest'
import { CombatMusicDirector } from '../../src/game/audio/combat-music'
import { createInitialState } from '../../src/game/data/masterdata'
import { stepDetection } from '../../src/game/simulation/detection'
import { FLAGSHIP_ID } from '../../src/game/simulation/mission'
import type { ShipEntity } from '../../src/game/simulation/types'
import { BattleSequence } from '../../src/game/ui/battle-sequence'
import { BossAlert } from '../../src/game/ui/boss-alert'

function encounter() {
  const state = createInitialState('destroyer', 10)
  const boss = state.entities.get(FLAGSHIP_ID) as ShipEntity
  const player = state.entities.get('ship.player') as ShipEntity
  boss.pos = { ...player.pos, x: player.pos.x + 1200 }
  return { state: stepDetection(state), boss, alert: new BossAlert() }
}

it('synchronizes detection and combat with the boss cues without repeating on every tick', () => {
  const { state, alert, boss } = encounter()
  const director = new CombatMusicDirector()
  const update = (tick: number) => {
    state.tick = tick
    alert.update(state, director.update(state) === 'bossBattle')
    return alert.current(state)
  }
  state.detectedByPlayer.delete(boss.id)
  expect(update(0)).toBeUndefined()
  state.detectedByPlayer.add(boss.id)
  expect(update(1)?.text).toBe('BOSS 発見')
  expect(update(2)?.t).toBeGreaterThan(0)
  state.detectedByPlayer.delete(boss.id)
  expect(update(3)).toBeUndefined()
  state.detectedByPlayer.add(boss.id)
  expect(update(100)).toBeUndefined()
  expect(update(121)?.text).toBe('BOSS 交戦開始')
  expect(update(181)).toBeUndefined()
  alert.reset()
  director.reset()
  expect(update(1)?.text).toBe('BOSS 発見')
})

it('prioritizes the kill over discovery and animates during the final mission frame', () => {
  const { state, alert, boss } = encounter()
  alert.update(state, false)
  boss.destroyed = true
  state.tick++
  state.detectedByPlayer.clear()
  state.eventLog = [{ type: 'entity.destroyed', tick: state.tick, targetId: boss.id }]
  state.missionResult = 'completed'
  alert.update(state, false)
  const sequence = new BattleSequence()
  sequence.finish()
  sequence.step()
  expect(alert.current(sequence.frame(state))).toMatchObject({ text: 'BOSS 撃破', pos: boss.pos })
  for (let i = 0; i < 75; i++) sequence.step()
  expect(alert.current(sequence.frame(state))).toBeUndefined()
  expect(state.tick).toBe(1)
})

it('reports a remote kill without disclosing a hidden position', () => {
  const { state, alert, boss } = encounter()
  state.detectedByPlayer.clear()
  state.eventLog = [{ type: 'entity.destroyed', tick: state.tick, targetId: 'ship.player' }]
  alert.update(state, false)
  expect(alert.current(state)).toBeUndefined()
  state.eventLog = [{ type: 'entity.destroyed', tick: state.tick, targetId: boss.id }]
  alert.update(state, false)
  expect(alert.current(state)).toMatchObject({ text: 'BOSS 撃破', pos: undefined })
})
