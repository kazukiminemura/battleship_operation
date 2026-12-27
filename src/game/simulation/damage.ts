import type { BuildingEntity, ShipEntity } from './types'

type DamageableEntity = ShipEntity | BuildingEntity

export function applyDamage<T extends DamageableEntity>(entity: T, amount: number, armorScale = 1, mitigationScale = 1): T {
  const armor = entity.kind === 'ship' ? entity.armor * armorScale : 0
  const mitigation = armor / (armor + 100) * mitigationScale
  const effective = amount * (1 - mitigation)
  // External impacts spend the barrier after armour. Repairs never replenish it.
  const barrier = entity.kind === 'ship' ? entity.barrier ?? 0 : 0
  const absorbed = Math.min(barrier, Math.max(0, effective))
  const newHp = Math.max(0, Math.min(entity.maxHp, entity.hp - (effective - absorbed)))
  if (absorbed) return { ...entity, hp: newHp, barrier: barrier - absorbed }
  return { ...entity, hp: newHp }
}

export function checkDestroyed<T extends DamageableEntity>(entity: T): T {
  if (entity.hp <= 0 && !entity.destroyed) {
    return { ...entity, destroyed: true }
  }
  return entity
}
