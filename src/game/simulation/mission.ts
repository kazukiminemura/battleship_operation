import type { CombatState, ShipEntity } from './types'

export function missionProgress(state: CombatState) {
  let ships = 0, sunk = 0, facilities = 0, ruined = 0
  for (const e of state.entities.values()) {
    if (e.kind === 'ship' && e.team === 'enemy') {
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

  const p = missionProgress(state)
  if (state.facilityGoal && p.percent >= state.facilityGoal) return 'completed'
  return p.ships > 0 && p.sunk === p.ships ? 'completed' : 'none'
}
