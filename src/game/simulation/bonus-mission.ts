import { SeededRandom } from './random'
import { fuelTank } from '../data/port'
import { campaignStages } from '../data/campaign-stages'
import { TICKS_PER_SECOND } from './ticker'
import type { CombatState, ShipEntity, Vec3 } from './types'

export interface BonusMission {
  kind: 'recover' | 'airfield' | 'fuel' | 'intercept'
  status: 'active' | 'complete' | 'expired'
  deadline: number
  reward: number
  progress: number
  required: number
  target?: Vec3
  initialKills: number
}

export const RECOVERY_RANGE = 650

// Salvage follows an actual wreck. Other orders can also arrive during a long approach.
function issue(state: CombatState): BonusMission | undefined {
  const index = state.bonusSeed === undefined ? (state.stage - 1) % 4
    : new SeededRandom(state.bonusSeed ^ Math.imul(state.stage, 9973)).nextInt(0, 3)
  const kind = (['recover', 'intercept', 'airfield', 'fuel'] as const)[index]
  if (!kind) return
  const ships = [...state.entities.values()].filter((e): e is ShipEntity => e.kind === 'ship' && e.team === 'enemy')
  const wrecks = ships.filter(e => e.destroyed)
  if (!wrecks.length && (kind === 'recover' || state.tick - (state.engagementTick ?? 0) < 12 * TICKS_PER_SECOND)) return
  const required = kind === 'fuel' ? 5 : kind === 'intercept' ? Math.min(3, ships.length - wrecks.length) : 1
  if (!required) return
  let target: Vec3 | undefined
  if (kind === 'recover') {
    // A salvo can sink several enemies in a different order from their spawn order.
    const first = state.eventLog.find(e => e.type === 'entity.destroyed' && wrecks.some(w => w.id === e.targetId))
    const wreck = wrecks.find(w => w.id === first?.targetId) ?? wrecks[0]!
    target = { ...wreck.pos }
  }
  return {
    kind, status: 'active', progress: 0, required, initialKills: wrecks.length,
    reward: 300 + Math.ceil(state.stage / 10) * 150,
    deadline: state.tick + TICKS_PER_SECOND * (kind === 'intercept' ? 60 : kind === 'recover' ? 75 : 150),
    target,
  }
}

export function stepBonusMission(state: CombatState, result: CombatState['missionResult']): CombatState {
  if (state.entryPath?.length || !campaignStages[state.stage - 1] || state.missionResult !== 'none') return state
  if (!state.bonus && (result !== 'none' || (state.tick - (state.engagementTick ?? 0) !== 12 * TICKS_PER_SECOND &&
      !state.eventLog.some(e => e.type === 'entity.destroyed')))) return state
  const mission = state.bonus ?? issue(state)
  if (!mission || mission.status !== 'active') return state

  const player = state.entities.get('ship.player')
  if (player?.kind !== 'ship') return state
  const distance = (point: Vec3) => Math.hypot(point.x - player.pos.x, point.y - player.pos.y)
  let target = mission.target
  let progress = 0
  if (mission.kind === 'recover') {
    progress = Number(!!target && distance(target) <= RECOVERY_RANGE)
  } else if (mission.kind === 'intercept') {
    for (const e of state.entities.values()) if (e.kind === 'ship' && e.team === 'enemy' && e.destroyed) progress++
    progress -= mission.initialKills
  } else {
    target = undefined
    for (const e of state.entities.values()) {
      if (e.kind !== 'building' || e.team !== 'enemy') continue
      if (mission.kind === 'fuel' ? e.templateId !== fuelTank : !e.templateId.includes('airfield')) continue
      if (e.destroyed) progress++
      else if (!target || distance(e.pos) < distance(target)) target = e.pos
    }
  }
  const complete = result !== 'failed' && state.tick <= mission.deadline && progress >= mission.required
  const status = complete ? 'complete' : result !== 'none' || state.tick >= mission.deadline ? 'expired' : 'active'
  const bonus: BonusMission = { ...mission, target, progress: Math.min(mission.required, progress), status }
  return complete ? { ...state, bonus, eventLog: [...state.eventLog, {
    tick: state.tick, type: 'objective.completed', targetId: 'bonus.' + mission.kind,
  }] } : { ...state, bonus }
}
