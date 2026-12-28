import { TICKS_PER_SECOND } from './ticker'
import { weaponSlot } from './player-commands'
import type { CombatState } from './types'

export type FireSurvey = Record<number, { arc: number; range: number }>

// One observation per ready slot per tick, regardless of target count.
export function fireAdvice(state: CombatState): string {
  const player = state.entities.get('ship.player')
  if (player?.kind !== 'ship') return ''
  let longest = TICKS_PER_SECOND - 1
  let advice = ''
  for (const [slot, weapon] of player.weapons.entries()) {
    const waits = state.metrics.fireSurvey?.[slot]
    if (!waits) continue
    const delay = Math.max(waits.arc, waits.range)
    if (delay <= longest) continue
    longest = delay
    const reason = waits.arc >= waits.range ? '射角外' : '射程外'
    const action = waits.arc >= waits.range ? '搭載位置を変更' : '長射程化を検討'
    advice = `自動射撃 #${weaponSlot(weapon, slot) + 1} ${weapon.name}　${reason}${(delay / TICKS_PER_SECOND).toFixed(1)}秒 → ${action}`
  }
  return advice
}
