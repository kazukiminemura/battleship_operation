import { fuelTank } from '../data/port'
import { isSubmerged } from './anti-submarine'
import { isSeabedBase } from './depth-charge'
import { applyDamage, checkDestroyed } from './damage'
import { shipContactDimensions } from './ship-contact'
import type { BuildingEntity, CombatEvent, CombatState, Entity, ShipEntity } from './types'

const blastDelay = 10
const blastRadius = 600
const blastPower = 132

export function recordBuildingDestruction(building: BuildingEntity, tick: number, events: CombatEvent[], sourceId?: string): BuildingEntity {
  events.push({ tick, type: 'entity.destroyed', sourceId, targetId: building.id, position: { ...building.pos } })
  return building.templateId === fuelTank ? { ...building, blastTick: tick + blastDelay } : building
}

// A bow inside the harbour can be exposed even when the bridge is outside the blast.
function distanceToHull(ship: ShipEntity, dx: number, dy: number) {
  const { length, beam } = shipContactDimensions(ship)
  const c = Math.cos(ship.angle), s = Math.sin(ship.angle)
  const along = Math.abs(dx * c + dy * s)
  const across = Math.abs(dy * c - dx * s)
  return Math.hypot(Math.max(0, along - length / 2), Math.max(0, across - beam / 2))
}

// One pulse per tank. Neighbours destroyed by this pulse only propagate on a later tick.
export function stepPortBlasts(entities: Map<string, Entity>, tick: number, events: CombatEvent[], state: CombatState) {
  let playerDamage = 0, enemiesDestroyed = 0
  for (const source of entities.values()) {
    if (source.kind !== 'building' || source.blastTick === undefined || source.blastTick > tick) continue
    entities.set(source.id, { ...source, blastTick: undefined })
    events.push({ tick, type: 'tank.exploded', sourceId: source.id, position: { ...source.pos }, blastRadius })
    for (const target of entities.values()) {
      if ((target.kind !== 'building' && target.kind !== 'ship') || target.destroyed || target.team === 'neutral') continue
      if (target.kind === 'ship' && isSubmerged(target, state)) continue
      if (target.kind === 'building' && isSeabedBase(target.templateId)) continue
      const dx = target.pos.x - source.pos.x, dy = target.pos.y - source.pos.y
      const distance = target.kind === 'ship' ? distanceToHull(target, dx, dy) : Math.hypot(dx, dy)
      if (distance >= blastRadius) continue
      // The quadratic falloff keeps the opposite tank farm from igniting on its own.
      let next = checkDestroyed(applyDamage(target, blastPower * (1 - distance / blastRadius) ** 2))
      const damage = target.hp - next.hp
      events.push({ tick, type: 'damage.taken', sourceId: source.id, targetId: target.id, damage, position: { ...target.pos } })
      if (target.id === 'ship.player') playerDamage += damage
      if (next.destroyed) {
        if (next.kind === 'building') next = recordBuildingDestruction(next, tick, events, source.id)
        else {
          if (next.team === 'enemy') enemiesDestroyed++
          events.push({ tick, type: 'entity.destroyed', sourceId: source.id, targetId: next.id, position: { ...next.pos } })
        }
      }
      entities.set(target.id, next)
    }
  }
  return { playerDamage, enemiesDestroyed }
}
