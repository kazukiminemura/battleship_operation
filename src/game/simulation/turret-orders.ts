import type { Command, ShipEntity, Vec3 } from './types'
import { firesImmediately } from './firing-arcs'
import { TICKS_PER_SECOND } from './ticker'

export interface TurretOrder { slot: number; target: Vec3; until: number }

// Direct fire and turret orders must resolve the same mount for a legacy type command.
export function fireSlot(ship: ShipEntity, cmd: Command): number | undefined {
  if (!cmd.type.startsWith('fire.')) return undefined
  const type = cmd.type === 'fire.primary' ? 'gun' : cmd.type.slice(5)
  const slot = cmd.type === 'fire.slot' ? Math.trunc(cmd.value ?? -1) : ship.weapons.findIndex(w => w.type === type)
  return ship.weapons[slot] ? slot : undefined
}

export function turretSlot(ship: ShipEntity, cmd: Command): number | undefined {
  if (!ship.traverse) return undefined
  const slot = fireSlot(ship, cmd)
  return slot !== undefined && ship.traverse.mounts.some(t => t.slot === slot) ? slot : undefined
}

// Retained orders expire after their last valid tick. Manual aim overrides automatic leads.
export function resolveTurretOrders(
  ship: ShipEntity,
  tick: number,
  requests: readonly Command[],
  manualCommands: readonly Command[],
): Map<number, TurretOrder> {
  const orders = new Map<number, TurretOrder>()
  for (const order of ship.traverse?.orders ?? []) {
    if (order.until >= tick && ship.weapons[order.slot]?.cooldownTick === 0) orders.set(order.slot, order)
  }
  for (const cmd of requests) {
    if (cmd.actorId !== ship.id || !cmd.target) continue
    const slot = turretSlot(ship, cmd)
    if (slot === undefined) continue
    const weapon = ship.weapons[slot]
    if (!weapon || weapon.ammo <= 0 || weapon.cooldownTick > 0) continue
    const manual = manualCommands.includes(cmd)
    const hold = manual && !firesImmediately(ship.id, weapon.type) ? 2 * TICKS_PER_SECOND : 0
    if (manual || !orders.has(slot)) orders.set(slot, { slot, target: cmd.target, until: tick + hold })
  }
  return orders
}
