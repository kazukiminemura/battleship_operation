import { fuelTank, isPortSite } from '../data/port'
import { applyDamage, checkDestroyed } from './damage'
import type { BuildingEntity, CombatEvent, Entity } from './types'

const blastDelay = 10
const blastRadius = 155

export function recordBuildingDestruction(building: BuildingEntity, tick: number, events: CombatEvent[], sourceId?: string): BuildingEntity {
  events.push({ tick, type: 'entity.destroyed', sourceId, targetId: building.id, position: { ...building.pos } })
  return building.templateId === fuelTank ? { ...building, blastTick: tick + blastDelay } : building
}

// One pulse per tank. Neighbours destroyed by this pulse only propagate on a later tick.
export function stepPortBlasts(entities: Map<string, Entity>, tick: number, events: CombatEvent[]) {
  for (const source of entities.values()) {
    if (source.kind !== 'building' || source.blastTick === undefined || source.blastTick > tick) continue
    entities.set(source.id, { ...source, blastTick: undefined })
    for (const target of entities.values()) {
      if (target.kind !== 'building' || target.destroyed || !isPortSite(target)) continue
      const distance = Math.hypot(target.pos.x - source.pos.x, target.pos.y - source.pos.y)
      if (distance > blastRadius) continue
      const next = checkDestroyed(applyDamage(target, 65))
      events.push({ tick, type: 'damage.taken', sourceId: source.id, targetId: target.id,
        damage: target.hp - next.hp, position: { ...target.pos } })
      entities.set(target.id, next.destroyed ? recordBuildingDestruction(next, tick, events, source.id) : next)
    }
  }
}
