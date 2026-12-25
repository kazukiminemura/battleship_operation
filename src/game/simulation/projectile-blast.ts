import { traceFor } from '../data/extended-weapons'
import { applyDamage, checkDestroyed } from './damage'
import { recordBuildingDestruction } from './port-damage'
import { firstShoreImpact } from './shore-contact'
import type { CombatEvent, Entity, MapObstacle, Metrics, ProjectileEntity, ShipEntity } from './types'
import { getWeaponStrategy } from './weapon-strategies'

// Scale the affected area with the rolled damage, including research bonuses.
export function blastRadius(power: number): number {
  return Math.min(220, 9 * Math.sqrt(Math.max(0, power)))
}

export function applyBlast(
  impact: CombatEvent, shot: ProjectileEntity, team: ShipEntity['team'], entities: Map<string, Entity>,
  islands: readonly MapObstacle[], events: CombatEvent[], metrics: Metrics,
): Metrics {
  const origin = impact.position
  if (!origin || shot.weaponType === 'aa' || traceFor(shot.weaponId)) return metrics
  const torpedo = shot.weaponType === 'torpedo'
  const timedMine = shot.weaponId === 'weapon.torpedo.mine.timer' && shot.vel.x === 0 && shot.vel.y === 0
  if (torpedo && impact.type === 'weapon.missed' && !timedMine) return metrics
  const radius = blastRadius(shot.damage)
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
    if (target.kind === 'ship' ? !strategy.canDamageShip(target) : !strategy.canTargetBuilding(target)) continue
    if (torpedo && firstShoreImpact(origin, target.pos, islands)) continue

    const amount = shot.damage * .25 * (1 - distance / radius)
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
    return { ...metrics, damageByWeapon: { ...metrics.damageByWeapon, [id]: (metrics.damageByWeapon[id] ?? 0) + dealt } }
  }
  return metrics
}
