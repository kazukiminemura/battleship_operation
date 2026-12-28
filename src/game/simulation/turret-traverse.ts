import { forwardBattery } from '../data/weapon-branches'
import { combatModelScale } from '../data/ship-dimensions'
import type { CombatState, Command, ShipEntity, Vec3 } from './types'
import { firesImmediately, isDirectionWithinFiringArc, mountedFiringArc, pointsInboard } from './firing-arcs'
import { TICKS_PER_SECOND } from './ticker'
import { safeYaw, type DeckBox, type Turret } from './turret-clearance'
import { weaponBallistics } from './weapon-strategies'
import { traceFor } from '../data/extended-weapons'
import { resolveTurretOrders, type TurretOrder } from './turret-orders'

export { safeYaw, type DeckBox, type Turret } from './turret-clearance'
export { fireSlot, turretSlot } from './turret-orders'

export interface TraverseState { mounts: Turret[]; orders: TurretOrder[]; structures?: DeckBox[] }

function delta(from: number, to: number) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from))
}

export function turretPivot(ship: ShipEntity, t: Turret) {
  const scale = combatModelScale(ship.templateId, ship.superweaponScale)
  const c = Math.cos(ship.angle), s = Math.sin(ship.angle)
  return { x: ship.pos.x + (c * t.x - s * t.z) * scale, y: ship.pos.y + (s * t.x + c * t.z) * scale }
}

// Transform display apertures independently of the neutral collision barrel.
export function visualMuzzles(ship: ShipEntity, turret: Turret, yaw = turret.yaw, pitch = turret.pitch ?? 0) {
  const kit = turret.apertures
  if (!kit) return
  const pivot = turretPivot(ship, turret)
  const scale = combatModelScale(ship.templateId, ship.superweaponScale)
  const angle = ship.angle - yaw - Math.PI / 2
  const c = Math.cos(angle), s = Math.sin(angle)
  const reach = kit.forward + kit.length * Math.cos(pitch) - kit.rise * Math.sin(pitch)
  const height = kit.height + kit.length * Math.sin(pitch) + kit.rise * Math.cos(pitch)
  return kit.offsets.map(offset => ({
    x: pivot.x + scale * (reach * c - offset * s),
    y: pivot.y + scale * (reach * s + offset * c),
    z: ship.pos.z + scale * height,
  }))
}

// Low-angle fire at short range, rising toward the maximum-range trajectory.
// The display parabola is derived from this same launch tangent.
export function gunPitch(ship: ShipEntity, t: Turret, target: Vec3) {
  const weapon = ship.weapons[t.slot]
  if (!weapon || !t.barrel) return 0
  const pivot = turretPivot(ship, t)
  const scale = combatModelScale(ship.templateId, ship.superweaponScale)
  const range = Math.max(1, Math.hypot(target.x - pivot.x, target.y - pivot.y) - t.barrel.forward * scale)
  const rise = target.z - t.barrel.height * scale
  const arc = weapon.type === 'aa' || traceFor(weapon.id) ? 0
    : (weapon.type === 'secondary' ? .42 : .96) * Math.min(1, range / weaponBallistics(weapon.id, weapon.type).maxRange)
  // Avoid depressing the tubes into the deck at point-blank range.
  return Math.max(0, Math.min(Math.PI * 4 / 9, Math.atan(rise / range + arc)))
}

export function bearing(ship: ShipEntity, t: Turret, target: Vec3) {
  const pivot = turretPivot(ship, t)
  return ship.angle - Math.atan2(target.y - pivot.y, target.x - pivot.x) - Math.PI / 2
}

export function onTarget(ship: ShipEntity, t: Turret, target: Vec3) {
  return Math.abs(delta(t.yaw, bearing(ship, t, target))) < 1e-7
}

function closest(ship: ShipEntity, opponents: readonly ShipEntity[]) {
  let target: Vec3 | undefined
  let distance = Infinity
  for (const e of opponents) {
    const d = (e.pos.x - ship.pos.x) ** 2 + (e.pos.y - ship.pos.y) ** 2
    if (d < distance) { target = e.pos; distance = d }
  }
  return target
}

// One slew per fixed tick, even if multiple sources request the same slot.
// Retain single-click orders briefly. Automatic fire submits fresh leads each tick.
export function trainGuns(state: CombatState, commands: Command[], automatic: Command[], aim?: Command, entities = new Map(state.entities)) {
  const fire: Command[] = []
  const requests = new Map<string, Command[]>()
  const idle = new Map<number, TurretOrder>()
  for (const cmd of [...commands, ...automatic]) {
    if (!cmd.target) continue
    const group = requests.get(cmd.actorId)
    if (group) group.push(cmd)
    else requests.set(cmd.actorId, [cmd])
  }
  const allies: ShipEntity[] = [], contacts: ShipEntity[] = []
  if (!state.entryPath?.length) for (const e of state.entities.values()) {
    if (e.kind !== 'ship' || e.destroyed) continue
    if (e.team === 'player') allies.push(e)
    else if (state.detectedByPlayer.has(e.id)) contacts.push(e)
  }
  for (const ship of state.entities.values()) {
    if (ship.kind !== 'ship' || ship.destroyed || !ship.traverse) continue
    const request = requests.get(ship.id)
    const orders = request || ship.traverse.orders.length
      ? resolveTurretOrders(ship, state.tick, request ?? [], commands) : idle
    const fallback = closest(ship, ship.team === 'enemy' ? allies : contacts)
    let slewing: Set<number> | undefined
    const mounts = ship.traverse.mounts.slice()
    // Later mounts must see the new yaw of earlier mounts when checking clearance.
    for (let i = 0; i < mounts.length; i++) {
      const t = mounts[i]!
      const weapon = ship.weapons[t.slot]
      // The live beam holds its world bearing through the helm step.
      if (weapon?.waveBeam) continue
      const order = weapon?.waveCharge ?? orders.get(t.slot)
      const pointer = aim?.actorId === ship.id && aim.value === t.slot ? aim.target : undefined
      const requested = order?.target ?? pointer ?? fallback
      const target = requested && weapon && pointsInboard(ship, t.slot, t.index, requested) ? undefined : requested
      const goal = target ? bearing(ship, t, target) : t.home
      let turn = delta(t.yaw, goal)
      if (weapon && ((pointer && !order) || forwardBattery(weapon.id))) {
        const mount = weapon.mounts?.[t.index] ?? weapon
        const arc = mountedFiringArc(weapon.id, weapon.type, mount)
        if (arc.width < 2 * Math.PI) {
          // Measure both angles from the arc centre to avoid crossing the blind sector.
          const center = -arc.center - Math.PI / 2
          const allowed = isDirectionWithinFiringArc(-goal - Math.PI / 2, arc)
          turn = delta(center, allowed ? goal : t.home) - delta(center, t.yaw)
        }
      }
      const pitch = target ? gunPitch(ship, t, target) : 0
      const previous = t.pitch ?? 0
      const step = .8 / TICKS_PER_SECOND
      const elevation = order ? pitch : previous + Math.max(-step, Math.min(step, pitch - previous))
      if (Math.abs(turn) < 1e-8) {
        if (previous !== elevation) mounts[i] = { ...t, pitch: elevation }
        continue
      }
      const speed = weapon?.type === 'gun' ? 2 : 4
      const limit = speed / TICKS_PER_SECOND
      const snap = weapon && order && firesImmediately(ship.id, weapon.type)
      const end = t.yaw + (snap ? turn : Math.max(-limit, Math.min(limit, turn)))
      const yaw = safeYaw(t, end, mounts)
      if (order && target && yaw === end && Math.abs(turn) > limit) {
        slewing ??= new Set<number>()
        slewing.add(t.slot)
      }
      mounts[i] = { ...t, yaw, pitch: elevation }
    }
    for (const [slot, order] of orders) {
      const weapon = ship.weapons[slot]
      if (!weapon || weapon.waveCharge || weapon.waveBeam) continue
      if (!firesImmediately(ship.id, weapon.type) &&
        (slewing?.has(slot) || !mounts.some(t => t.slot === slot && onTarget(ship, t, order.target)))) continue
      fire.push({ type: 'fire.slot', tick: state.tick, actorId: ship.id, value: slot, target: order.target })
    }
    entities.set(ship.id, { ...ship, traverse: { ...ship.traverse, mounts, orders: [...orders.values()] } })
  }
  return { state: { ...state, entities }, fire }
}
