import { COASTAL_BATTERY, FIRST_AIR_STAGE } from '../data/coastal-battery'
import { TICKS_PER_SECOND } from './ticker'
import type { CombatState, ProjectileEntity } from './types'

export function stepCoastalBattery(state: CombatState): CombatState {
  const elapsed = state.tick - (state.engagementTick ?? 0)
  if (state.stage >= FIRST_AIR_STAGE || state.missionResult !== 'none' ||
      elapsed % (6 * TICKS_PER_SECOND) !== 3 * TICKS_PER_SECOND) return state
  const player = state.entities.get('ship.player')
  if (player?.kind !== 'ship' || player.destroyed) return state
  const range = (player.damageControl?.smoke ? 300 : 1600) * (1 - (player.systems?.stealth ?? 0) / 200)
  for (const gun of state.entities.values()) {
    if (gun.kind !== 'building' || gun.templateId !== COASTAL_BATTERY || gun.team !== 'enemy' || gun.destroyed) continue
    const dx = player.pos.x - gun.pos.x, dy = player.pos.y - gun.pos.y
    const distance = Math.hypot(dx, dy)
    if (distance > range) continue
    // No lead or homing. A moving ship can evade even at close range.
    const flight = Math.max(TICKS_PER_SECOND, Math.ceil(distance / 20))
    const shell: ProjectileEntity = {
      kind: 'projectile', id: `proj.${gun.id}.${state.tick}`, ownerId: gun.id,
      weaponId: 'weapon.gun.coastal', weaponType: 'gun',
      pos: { ...gun.pos }, launchPos: { ...gun.pos }, targetPos: { ...player.pos },
      vel: { x: dx / flight, y: dy / flight, z: 0 },
      lifetime: flight, initialLifetime: flight, maxHeight: 220,
      damage: 24 + 6 * Math.floor((state.stage - 1) / 10), destroyed: false,
    }
    const entities = new Map(state.entities)
    entities.set(shell.id, shell)
    return { ...state, entities, eventLog: [...state.eventLog, {
      tick: state.tick, type: 'weapon.fired', sourceId: gun.id, weaponId: shell.weaponId,
      position: shell.launchPos, targetPosition: shell.targetPos, salvoCount: 1,
    }] }
  }
  return state
}
