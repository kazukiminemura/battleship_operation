import { requiresOperation } from '../data/campaign-operations'
import type { CombatState, ShipEntity } from './types'

export const FLAGSHIP_ID = 'ship.enemy.boss.dreadnought'

export function flagshipSunk(state: CombatState) {
  const flagship = state.entities.get(FLAGSHIP_ID)
  return flagship?.kind === 'ship' && flagship.team === 'enemy' && flagship.destroyed
}

export function missionProgress(state: CombatState) {
  let ships = 0, sunk = 0, facilities = 0, ruined = 0
  for (const e of state.entities.values()) {
    if (e.kind === 'ship' && e.team === 'enemy') {
      if (state.opening === 'convoy' && e.templateId !== 'hull.enemy.transport') continue
      ships++
      if (e.destroyed) sunk++
    } else if (e.kind === 'building' && e.team === 'enemy') {
      facilities++
      if (e.destroyed) ruined++
    }
  }
  return { ships, sunk, facilities, ruined, percent: facilities ? Math.floor(100 * ruined / facilities) : 0 }
}

export function evaluateMission(state: CombatState): 'none' | 'completed' | 'failed' {
  const player = state.entities.get('ship.player') as ShipEntity | undefined

  // mission failed if player is destroyed
  if (player && player.destroyed) return 'failed'
  if (state.operation?.outcome) return state.operation.outcome

  if (requiresOperation(state.stage)) return 'none'
  if (state.flagshipGoal) return flagshipSunk(state) ? 'completed' : 'none'

  const p = missionProgress(state)
  if (state.facilityGoal && p.percent >= state.facilityGoal) return 'completed'
  return p.ships > 0 && p.sunk === p.ships ? 'completed' : 'none'
}
