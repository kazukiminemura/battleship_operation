import { combatModelScale } from '../data/ship-dimensions'
import type { CombatState, Command, ShipEntity, Vec3 } from './types'
import { firesImmediately } from './firing-arcs'
import { TICKS_PER_SECOND } from './ticker'
import { safeYaw, type Turret } from './turret-clearance'
import { resolveTurretOrders, type TurretOrder } from './turret-orders'

export { reach, safeYaw, turretHousing, type DeckBox, type Turret } from './turret-clearance'
export { fireSlot, turretSlot } from './turret-orders'

export interface TraverseState { mounts: Turret[]; orders: TurretOrder[] }

function delta(from: number, to: number) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from))
}

export function turretPivot(ship: ShipEntity, t: Turret) {
  const scale = combatModelScale(ship.templateId)
  const c = Math.cos(ship.angle), s = Math.sin(ship.angle)
  return { x: ship.pos.x + (c * t.x - s * t.z) * scale, y: ship.pos.y + (s * t.x + c * t.z) * scale }
}

function bearing(ship: ShipEntity, t: Turret, target: Vec3) {
  const pivot = turretPivot(ship, t)
  return ship.angle - Math.atan2(target.y - pivot.y, target.x - pivot.x) - Math.PI / 2
}

export function onTarget(ship: ShipEntity, t: Turret, target: Vec3) {
  return Math.abs(delta(t.yaw, bearing(ship, t, target))) < 1e-7
}

function closest(ship: ShipEntity, state: CombatState) {
  if (state.entryPath?.length) return
  let target: Vec3 | undefined
  let distance = Infinity
  for (const e of state.entities.values()) {
    if (e.kind !== 'ship' || e.team === ship.team || e.destroyed) continue
    if (ship.team === 'player' && !state.detectedByPlayer.has(e.id)) continue
    const d = (e.pos.x - ship.pos.x) ** 2 + (e.pos.y - ship.pos.y) ** 2
    if (d < distance) { target = e.pos; distance = d }
  }
  return target
}

// One slew per fixed tick, even if multiple sources request the same slot.
// Retain single-click orders briefly. Automatic fire submits fresh leads each tick.
export function trainGuns(state: CombatState, commands: Command[], automatic: Command[]) {
  const entities = new Map(state.entities)
  const fire: Command[] = []
  const requests = [...commands, ...automatic]
  for (const ship of state.entities.values()) {
    if (ship.kind !== 'ship' || ship.destroyed || !ship.traverse) continue
    const orders = resolveTurretOrders(ship, state.tick, requests, commands)
    const fallback = closest(ship, state)
    const slewing = new Set<number>()
    const mounts = ship.traverse.mounts.slice()
    // Later mounts must see the new yaw of earlier mounts when checking clearance.
    for (const [i, t] of mounts.entries()) {
      const target = orders.get(t.slot)?.target ?? fallback
      const turn = delta(t.yaw, target ? bearing(ship, t, target) : t.home)
      if (Math.abs(turn) < 1e-8) continue
      const speed = ship.weapons[t.slot]?.type === 'gun' ? 2 : 4
      const limit = speed / TICKS_PER_SECOND
      const weapon = ship.weapons[t.slot]
      const snap = weapon && orders.has(t.slot) && firesImmediately(ship.id, weapon.type)
      const end = t.yaw + (snap ? turn : Math.max(-limit, Math.min(limit, turn)))
      const yaw = safeYaw(t, end, mounts)
      if (yaw === end && Math.abs(turn) > limit) slewing.add(t.slot)
      mounts[i] = { ...t, yaw }
    }
    for (const [slot, order] of orders) {
      const weapon = ship.weapons[slot]
      if (!weapon) continue
      if (!firesImmediately(ship.id, weapon.type) &&
        (slewing.has(slot) || !mounts.some(t => t.slot === slot && onTarget(ship, t, order.target)))) continue
      fire.push({ type: 'fire.slot', tick: state.tick, actorId: ship.id, value: slot, target: order.target })
    }
    entities.set(ship.id, { ...ship, traverse: { mounts, orders: [...orders.values()] } })
  }
  return { state: { ...state, entities }, fire }
}
