import { TICKS_PER_SECOND as second } from './ticker'
import { isDepthCharge } from './depth-charge'
import type { CombatState, ShipEntity } from './types'

export function isSubmarine(ship: Pick<ShipEntity, 'templateId'>): boolean {
  return ship.templateId === 'hull.enemy.submarine' || ship.templateId === 'hull.enemy.submarine-carrier'
}

export function isSubmerged(ship: Pick<ShipEntity, 'templateId'>, state: Pick<CombatState, 'tick' | 'engagementTick' | 'entryPath'>) {
  if (!isSubmarine(ship) || state.entryPath?.length) return false
  return (state.tick - (state.engagementTick ?? 0)) % (12 * second) >= 8 * second
}

export function canAttackSubmarine(id?: string): boolean {
  return !!id && (isDepthCharge(id) || id.startsWith('weapon.torpedo.mine.') ||
    id.startsWith('weapon.torpedo.asw.') || id.startsWith('weapon.missile.asw.') ||
    id === 'weapon.aa.sam.hybrid')
}
