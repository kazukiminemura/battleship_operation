import { batterySpec } from '../data/coastal-battery'
import { laser } from '../data/debug-batteries'
import { TICKS_PER_SECOND } from './ticker'
import type { CombatState, ProjectileEntity } from './types'
import { getWeaponConfig } from './weapon-strategies'

const batteryWeapons = {
  gun: { id: 'weapon.gun.coastal', type: 'gun' },
  missile: { id: 'weapon.missile.cruise.cl', type: 'missile' },
  laser: { id: laser.id, type: 'gun' },
} as const

export function stepCoastalBattery(state: CombatState): CombatState {
  const sinceFirstShot = state.tick - (state.engagementTick ?? 0) - 3 * TICKS_PER_SECOND
  if (state.missionResult !== 'none' || state.entryPath?.length || sinceFirstShot < 0) return state
  const player = state.entities.get('ship.player')
  if (player?.kind !== 'ship' || player.destroyed) return state
  let next = state
  for (const gun of state.entities.values()) {
    if (gun.kind !== 'building' || gun.team !== 'enemy' || gun.destroyed || gun.hp <= 0) continue
    if (state.tick < (gun.nextShotTick ?? 0)) continue
    const spec = batterySpec(gun.templateId)
    if (!spec) continue
    const range = (player.damageControl?.smoke ? 300 : spec.range) * (1 - (player.systems?.stealth ?? 0) / 200)
    const distance = Math.hypot(player.pos.x - gun.pos.x, player.pos.y - gun.pos.y)
    if (distance > range) continue
    const weapon = batteryWeapons[spec.kind]
    const config = getWeaponConfig(weapon.id, weapon.type)
    const flight = Math.max(TICKS_PER_SECOND, Math.ceil(distance / config.speed))
    // The first projectile step is on this tick, after ship movement. Lock aim once so turns can dodge.
    const x = player.pos.x + player.vel.x * (flight - 1)
    const y = player.pos.y + player.vel.y * (flight - 1)
    const shell: ProjectileEntity = {
      kind: 'projectile', id: `proj.${gun.id}.${state.tick}`, ownerId: gun.id,
      weaponId: weapon.id, weaponType: weapon.type,
      pos: { ...gun.pos }, launchPos: { ...gun.pos }, targetPos: { x, y, z: player.pos.z },
      vel: { x: (x - gun.pos.x) / flight, y: (y - gun.pos.y) / flight, z: 0 },
      lifetime: flight, initialLifetime: flight, maxHeight: config.maxHeight,
      damage: spec.damage * (state.enemyModifiers?.attack ?? 1), destroyed: false,
    }
    if (next === state) next = { ...state, entities: new Map(state.entities), eventLog: [...state.eventLog] }
    next.entities.set(gun.id, { ...gun, nextShotTick: state.tick + Math.round(spec.interval * TICKS_PER_SECOND) })
    next.entities.set(shell.id, shell)
    next.eventLog.push({
      tick: state.tick, type: 'weapon.fired', sourceId: gun.id, weaponId: shell.weaponId,
      position: shell.launchPos, targetPosition: shell.targetPos, salvoCount: 1,
    })
  }
  return next
}
