import { combatModelScale } from '../data/ship-dimensions'
import type { CombatState, Command, ShipEntity, Vec3 } from './types'
import { firesImmediately } from './firing-arcs'
import { TICKS_PER_SECOND } from './ticker'

// Ship-local X toward the bow, Z to starboard. All lengths share the kit's units.
export interface DeckBox {
  x: number; z: number; halfX: number; halfZ: number; bottom: number; top: number
  housing?: boolean
}
export interface Turret {
  slot: number
  index: number
  visual: number
  x: number
  z: number
  home: number
  yaw: number
  boxes: DeckBox[]
  obstacles: DeckBox[]
  radius: number
}
interface Order { slot: number; target: Vec3; until: number }
export interface TraverseState { mounts: Turret[]; orders: Order[] }

interface OrientedBox extends DeckBox { c: number; s: number }

function pose(t: Turret, box: DeckBox, yaw: number): OrientedBox {
  const c = Math.cos(yaw - t.home), s = Math.sin(yaw - t.home)
  const dx = box.x - t.x, dz = box.z - t.z
  return { ...box, x: t.x + dx * c + dz * s, z: t.z - dx * s + dz * c, c, s }
}

export function turretHousing(t: Turret) {
  const housing = t.boxes.find(box => box.housing)
  return housing && pose(t, housing, t.yaw)
}

// Separating axes of both oriented rectangles. Padding encloses the swept motion.
function overlaps(a: OrientedBox, b: OrientedBox, padding: number): boolean {
  if (a.top <= b.bottom + 1e-7 || b.top <= a.bottom + 1e-7) return false
  const x = a.x - b.x, z = a.z - b.z
  const c = Math.abs(a.c * b.c + a.s * b.s), s = Math.abs(a.c * b.s - a.s * b.c)
  return Math.abs(x * a.c - z * a.s) < a.halfX + c * b.halfX + s * b.halfZ + padding &&
    Math.abs(x * a.s + z * a.c) < a.halfZ + s * b.halfX + c * b.halfZ + padding &&
    Math.abs(x * b.c - z * b.s) < b.halfX + c * a.halfX + s * a.halfZ + padding &&
    Math.abs(x * b.s + z * b.c) < b.halfZ + s * a.halfX + c * a.halfZ + padding
}

export function reach(t: Pick<Turret, 'x' | 'z'>, box: DeckBox): number {
  return Math.hypot(Math.abs(box.x - t.x) + box.halfX, Math.abs(box.z - t.z) + box.halfZ)
}

// For any point on the mount, distance from its mid-step pose is bounded
// by radius * half-angle. Subdivide only uncertain intervals, in time order.
export function safeYaw(t: Turret, end: number, others: readonly Turret[]): number {
  const blockers: OrientedBox[] = t.obstacles.map(box => ({ ...box, c: 1, s: 0 }))
  for (const other of others) {
    if (other.visual === t.visual || (other.x - t.x) ** 2 + (other.z - t.z) ** 2 > (other.radius + t.radius) ** 2) continue
    for (const box of other.boxes) blockers.push(pose(other, box, other.yaw))
  }
  if (blockers.length === 0) return end
  function sweep(start: number, finish: number): number {
    const mid = (start + finish) / 2
    for (const box of t.boxes) {
      const atMid = pose(t, box, mid)
      const travel = reach(t, box) * Math.abs(mid - start)
      if (!blockers.some(other => overlaps(atMid, other, travel))) continue
      if (Math.abs(finish - start) < .0001) return start
      const first = sweep(start, mid)
      return first === mid ? sweep(mid, finish) : first
    }
    return finish
  }
  return sweep(t.yaw, end)
}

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

// One slew per fixed tick, even if multiple sources request the same slot.
// Retain single-click orders briefly. Automatic fire submits fresh leads each tick.
export function trainGuns(state: CombatState, commands: Command[], automatic: Command[]) {
  const entities = new Map(state.entities)
  const fire: Command[] = []
  const requests = [...commands, ...automatic]
  for (const ship of state.entities.values()) {
    if (ship.kind !== 'ship' || ship.destroyed || !ship.traverse) continue
    const orders = new Map(ship.traverse.orders.filter(o => o.until >= state.tick && ship.weapons[o.slot]?.cooldownTick === 0).map(o => [o.slot, o]))
    for (const cmd of requests) {
      if (cmd.actorId !== ship.id || !cmd.target) continue
      const slot = turretSlot(ship, cmd)
      if (slot === undefined) continue
      const weapon = ship.weapons[slot]
      if (!weapon || weapon.ammo <= 0 || weapon.cooldownTick > 0) continue
      const manual = commands.includes(cmd)
      const hold = manual && !firesImmediately(ship.id, weapon.type) ? 2 * TICKS_PER_SECOND : 0
      if (manual || !orders.has(slot)) orders.set(slot, { slot, target: cmd.target, until: state.tick + hold })
    }
    const fallback = closest(ship, state)
    const slewing = new Set<number>()
    const mounts = ship.traverse.mounts.slice()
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
