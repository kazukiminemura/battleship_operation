import type { ProjectileEntity } from './types'
import { getWeaponConfig } from './weapon-strategies'

export type MineKind = 'contact' | 'field' | 'guided' | 'timer'

export function mineKind(id?: string): MineKind | undefined {
  if (!id?.startsWith('weapon.torpedo.mine.')) return
  const kind = id.slice('weapon.torpedo.mine.'.length)
  if (kind === 'contact' || kind === 'field' || kind === 'guided' || kind === 'timer') return kind
}

export function isAnchoredMine(shot: Pick<ProjectileEntity, 'weaponId' | 'vel'>): boolean {
  return shot.vel.x === 0 && shot.vel.y === 0 && !!mineKind(shot.weaponId)
}

export function mineTriggerRadius(kind: MineKind): number {
  return kind === 'guided' ? 75 : getWeaponConfig('weapon.torpedo.mine.' + kind, 'torpedo').hitRadius
}
