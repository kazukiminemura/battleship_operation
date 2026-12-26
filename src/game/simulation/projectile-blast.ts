import { traceFor } from '../data/extended-weapons'
import { isSubmarine } from './anti-submarine'
import { depthChargeRadius, isSeabedBase } from './depth-charge'
import { applyDamage, checkDestroyed } from './damage'
import { recordBuildingDestruction } from './port-damage'
import { firstShoreImpact } from './shore-contact'
import type { CombatEvent, CombatState, Entity, MapObstacle, Metrics, ProjectileEntity, ShipEntity } from './types'
import { getWeaponStrategy } from './weapon-strategies'
import { addWeaponTotal } from './weapon-metrics'

// Scale the affected area with the rolled damage, including research bonuses.
export function blastRadius(power: number): number {
  return Math.min(220, 9 * Math.sqrt(Math.max(0, power)))
}

export function applyBlast(
  impact: CombatEvent, shot: ProjectileEntity, team: ShipEntity['team'], entities: Map<string, Entity>,
  islands: readonly MapObstacle[], events: CombatEvent[], metrics: Metrics, state: CombatState,
): Metrics {
  const origin = impact.position
  if (!origin || shot.weaponType === 'aa' || traceFor(shot.weaponId)) return metrics
  const torpedo = shot.weaponType === 'torpedo'
  const timedMine = shot.weaponId === 'weapon.torpedo.mine.timer' && shot.vel.x === 0 && shot.vel.y === 0
  const depthRadius = depthChargeRadius(shot.weaponId)
  if (torpedo && impact.type === 'weapon.missed' && !timedMine && !depthRadius) return metrics
  const radius = depthRadius || blastRadius(shot.damage)
  if (!radius) return metrics
  impact.blastRadius = radius
  const strategy = getWeaponStrategy(shot.weaponType)
  let dealt = 0, taken = 0, sunk = 0
  for (const target of entities.values()) {
    if (target.kind !== 'ship' && target.kind !== 'building') continue
    if (target.destroyed || target.id === impact.targetId || target.team === team || target.team === 'neutral') continue
    const dx = target.pos.x - origin.x, dy = target.pos.y - origin.y
    if (dx * dx + dy * dy >= radius * radius) continue
    const distance = Math.hypot(dx, dy)
    if (target.kind === 'ship') {
      if (!strategy.canDamageShip(target, shot.weaponId, state)) continue
    } else if (depthRadius ? !isSeabedBase(target.templateId) : !strategy.canTargetBuilding(target)) continue
    if (torpedo && firstShoreImpact(origin, target.pos, islands)) continue

    // The inner third of the shock wave can catch several submarines at full power.
    // Surface ships only receive the usual attenuated splash.
    const falloff = 1 - distance / radius
    const amount = depthRadius && target.kind === 'building' ? target.hp
      : depthRadius && isSubmarine(target) ? shot.damage * Math.min(1, 1.5 * falloff)
      : shot.damage * .25 * falloff
    let next = checkDestroyed(applyDamage(target, amount))
    const damage = target.hp - next.hp
    dealt += damage
    events.push({ tick: impact.tick, type: 'damage.taken', sourceId: shot.ownerId, targetId: target.id,
      damage, blastRadius: radius, position: { ...target.pos }, weaponId: impact.weaponId })
    if (target.id === 'ship.player') taken += damage
    if (next.destroyed) {
      if (next.kind === 'building') next = recordBuildingDestruction(next, impact.tick, events, shot.ownerId)
      else {
        events.push({ tick: impact.tick, type: 'entity.destroyed', sourceId: shot.ownerId, targetId: next.id, position: { ...next.pos } })
        if (next.team === 'enemy') sunk++
      }
    }
    entities.set(next.id, next)
  }
  if (taken || sunk) metrics = { ...metrics, playerDamageTaken: metrics.playerDamageTaken + taken, enemiesDestroyed: metrics.enemiesDestroyed + sunk }
  if (team === 'player' && dealt > 0) {
    const id = shot.weaponId ?? shot.weaponType
    return { ...metrics, damageByWeapon: addWeaponTotal(metrics.damageByWeapon, id, dealt) }
  }
  return metrics
}
