import { campaignStages } from '../data/campaign-stages'
import { TRANSPORT_ID } from '../simulation/escorts'
import { flagshipSunk, missionProgress } from '../simulation/mission'
import { assignment } from '../simulation/operations'
import { TICKS_PER_SECOND } from '../simulation/ticker'
import type { CombatState } from '../simulation/types'

function challenge(stage: number) {
  const plan = campaignStages[stage - 1]
  return assignment(stage)?.kind ?? (plan?.boss ? 'flagship' : plan?.facilityGoal ? 'port' : 'fleet')
}

const descriptions = {
  escort: '輸送船耐久80%以上で護衛完遂',
  recon: '自艦被害ゼロで偵察完遂',
  withdraw: '味方全艦生還で退避完遂',
  raid: '60秒以内に飛行場破壊',
  defend: '交戦から50秒以内に防衛完遂',
  siege: '90秒以内に両施設破壊',
  flagship: '自艦耐久70%以上で旗艦撃沈',
  port: '75秒以内に施設破壊率達成',
  fleet: '60秒以内に敵艦全滅',
}

export function masteryGoal(stage: number): string {
  if (campaignStages[stage - 1]?.opening === 'submarines') return '60秒以内に潜水艦2隻撃破'
  if (campaignStages[stage - 1]?.opening === 'convoy') return '60秒以内に輸送船団撃破'
  return campaignStages[stage - 1] ? descriptions[challenge(stage)] : ''
}

function mastered(state: CombatState): boolean {
  const kind = challenge(state.stage)
  if (assignment(state.stage) && state.operation?.outcome !== 'completed') return false
  const seconds = ((state.extraction?.startedTick ?? state.tick) - (state.engagementTick ?? 0)) / TICKS_PER_SECOND
  switch (kind) {
    case 'escort': {
      const cargo = state.entities.get(TRANSPORT_ID)
      return cargo?.kind === 'ship' && cargo.hp >= .8 * cargo.maxHp
    }
    case 'recon': return state.metrics.playerDamageTaken === 0
    case 'withdraw': return ![...state.entities.values()].some(e => e.kind === 'ship' && e.team === 'player' && e.destroyed)
    case 'raid': return seconds <= 60
    case 'defend': return seconds <= 50
    case 'siege': return seconds <= 90
    case 'flagship': {
      const player = state.entities.get('ship.player')
      return flagshipSunk(state) && player?.kind === 'ship' && player.hp >= .7 * player.maxHp
    }
    case 'port': return seconds <= 75 && missionProgress(state).percent >= (state.facilityGoal ?? 100)
    case 'fleet': {
      const { ships, sunk } = missionProgress(state)
      return seconds <= 60 && ships > 0 && ships === sunk
    }
  }
}

export function masteryValue(stage: number) {
  return 300 + 100 * Math.ceil(stage / 10)
}

export function masteryReward(state: CombatState): number {
  return state.missionResult === 'completed' && mastered(state) ? masteryValue(state.stage) : 0
}
