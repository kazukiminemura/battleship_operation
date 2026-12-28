import { FoamBatch, FOAM_VARIANTS } from './foam-batch'
import { movementScale } from '../simulation/movement'
import type { CombatState, ShipEntity } from '../simulation/types'
import type { BowProfile } from './bow-profile'

type WorldToScreen = (wx: number, wy: number) => [number, number]

interface SternTrailPoint {
  x: number
  y: number
  speed: number
  gap: boolean
  heading: number
  tick: number
}

const TRAIL_HISTORY = 84
const TRAIL_RECORD_INTERVAL = 2
type WaterlinePoint = (ship: ShipEntity, longitudinal: number, lateral?: number) => { x: number; y: number } | undefined

export class ShipWakeRenderer {
  private trails = new Map<string, SternTrailPoint[]>()
  private lastRecordedTick = -1

  trail(id: string): readonly SternTrailPoint[] {
    return this.trails.get(id) ?? []
  }

  update(ships: readonly ShipEntity[], tick: number, waterline: WaterlinePoint, state: Pick<CombatState, 'opening'> = {}): void {
    if (tick === this.lastRecordedTick) return
    if (tick < this.lastRecordedTick) this.trails.clear()
    this.lastRecordedTick = tick
    const alive = new Set<string>()
    for (const ship of ships) {
      alive.add(ship.id)
      const stern = waterline(ship, ship.speed < 0 ? .5 : -.5)
      if (!stern) continue
      let trail = this.trails.get(ship.id)
      if (!trail) { trail = []; this.trails.set(ship.id, trail) }
      const last = trail.at(-1)
      if (Math.abs(ship.speed) > .03) {
        // A collision correction or sudden change of heading is not propulsion.
        // Let the old foam dissipate without drawing across the displacement.
        const distance = last ? Math.hypot(stern.x - last.x, stern.y - last.y) : 0
        const expected = last ? (tick - last.tick) * movementScale(state) * Math.max(Math.abs(ship.speed), Math.abs(last.speed)) : 0
        const gap = !last || last.speed * ship.speed < 0 || distance > expected * 2 + 5 ||
          Math.cos(ship.angle - last.heading) < .9
        const interval = ships.length >= 80 ? 5 : TRAIL_RECORD_INTERVAL
        if (gap || tick - last.tick >= interval) {
          trail.push({ x: stern.x, y: stern.y, speed: ship.speed, heading: ship.angle, tick, gap })
        }
      }
      while (trail.length && (trail.length > TRAIL_HISTORY || tick - trail[0]!.tick >= TRAIL_HISTORY * TRAIL_RECORD_INTERVAL)) trail.shift()
    }

    for (const id of this.trails.keys()) {
      if (!alive.has(id)) this.trails.delete(id)
    }
  }

  render(
    batch: FoamBatch,
    profile: (id: string, direction: number) => BowProfile | undefined,
    w2s: WorldToScreen,
    ships: readonly ShipEntity[],
    tick: number,
    waterline: WaterlinePoint,
    simpleWake?: (id: string) => boolean,
  ): void {
    batch.clear()
    for (const ship of ships) {
      const direction = ship.speed < 0 ? -1 : 1
      const stern = waterline(ship, -.5 * direction)
      if (stern && simpleWake?.(ship.id)) {
        const trail = this.trails.get(ship.id)
        if (trail?.length && ship.maxSpeed > 0) {
          drawDistantTrail(batch, w2s, trail, tick, ship, stern)
        }
        continue
      }
      const bow = waterline(ship, .5 * direction)
      const port = waterline(ship, 0, -.5)
      const starboard = waterline(ship, 0, .5)
      if (!stern || !bow || !port || !starboard || !(ship.maxSpeed > 0)) continue
      const [sx, sy] = w2s(stern.x, stern.y)
      const [bx, by] = w2s(bow.x, bow.y)
      const [px, py] = w2s(port.x, port.y)
      const [tx, ty] = w2s(starboard.x, starboard.y)
      const beam = Math.max(3, Math.hypot(tx - px, ty - py))
      const strength = Math.min(1, Math.abs(ship.speed) / ship.maxSpeed) ** .55
      const trail = this.trails.get(ship.id)
      if (trail?.length) drawSternTrail(batch, w2s, trail, tick, beam, ship.maxSpeed, sx, sy, ship.speed)
      if (Math.abs(ship.speed) <= .03) continue
      const radius = Math.hypot(bx - sx, by - sy) * .5 + beam
      if (bx < -radius || by < -radius || bx > batch.width + radius || by > batch.height + radius) continue

      const outline = profile(ship.id, direction)
      if (outline) drawBowFoam(batch, outline, bx, by, beam, strength, tick)
    }
    batch.commit()
  }
}

function drawBowFoam(
  batch: FoamBatch, outline: BowProfile,
  bx: number, by: number, beam: number, strength: number, tick: number,
) {
  const { angle, length, sides } = outline
  const cos = Math.cos(angle), sin = Math.sin(angle)
  const reach = length * .27
  const count = beam < 12 ? 5 : 10
  for (const [index, edge] of sides.entries()) {
    const sign = index === 0 ? -1 : 1
    let cursor = 1, travelled = 0
    for (let i = 0; i < count; i++) {
      const t = i / count
      const distance = reach * t
      while (cursor < edge.length) {
        const a = edge[cursor - 1]!, b = edge[cursor]!
        const dx = b.x - a.x, dy = b.y - a.y
        const span = Math.hypot(dx, dy)
        if (travelled + span <= distance) {
          travelled += span
          cursor++
          continue
        }
        const u = (distance - travelled) / span
        const offset = sign * beam * (.026 + t * t * .19)
        const pulse = Math.sin(tick * .22 - i * 1.3 + index)
        const x = a.x + dx * u - dy / span * offset
        const y = a.y + dy * u + dx / span * offset
        batch.add(i + index, strength * (1 - t) * (.83 + .16 * pulse),
          bx + cos * x - sin * y, by + sin * x + cos * y,
          angle + Math.atan2(dy, dx), reach * 3.6 / count, beam * (.25 + .45 * t + .035 * pulse))
        break
      }
    }
  }
}

// For small hulls a few curved foam streaks suffice. Follow
// the actual recorded stern, never connect across a teleport or course reversal.
function drawDistantTrail(batch: FoamBatch, w2s: WorldToScreen, trail: SternTrailPoint[],
  tick: number, ship: ShipEntity, stern: { x: number; y: number }) {
  let [sx, sy] = w2s(stern.x, stern.y)
  let previous = tick, speed = ship.speed, count = 0
  for (let i = trail.length - 1; i >= 0 && count < 6; i--) {
    const p = trail[i]!
    const age = (tick - p.tick) / 83
    if (age >= 1 || previous - p.tick > 16 || p.speed * speed < 0 || trail[i + 1]?.gap) break
    if (!p.gap && previous - p.tick < 10 && i > 0) continue
    const [x, y] = w2s(p.x, p.y)
    const dx = x - sx, dy = y - sy
    const length = Math.hypot(dx, dy)
    if (length > .05) {
      const power = Math.min(1, Math.abs(p.speed) / ship.maxSpeed)
      const width = Math.max(2.2, length * .5)
      batch.add(p.tick, (.64 - .54 * age) * power, .5 * (x + sx), .5 * (y + sy),
        Math.atan2(dy, dx), length * 1.89, width * (1 + age))
      count++
    }
    previous = p.tick
    speed = p.speed
    sx = x
    sy = y
    if (p.gap) break
  }
}

function drawSternTrail(
  batch: FoamBatch, w2s: WorldToScreen,
  trail: SternTrailPoint[], tick: number, beam: number, maxSpeed: number,
  sx: number, sy: number, speed: number,
): void {
  // Keep foam anchored to the water. Weight by distance so slow turns don't bleach it.
  let x = sx, y = sy, previousTick = tick, previousSpeed = speed
  const lifetime = TRAIL_HISTORY * TRAIL_RECORD_INTERVAL
  for (let i = trail.length - 1; i >= 0; i--) {
    const point = trail[i]!
    const age = (tick - point.tick) / lifetime
    if (age >= 1) break
    // Carry newly expelled water aft along the heading at emission. As it
    // loses momentum it stays behind, independent of subsequent rudder input.
    const power = Math.sqrt(Math.min(1, Math.abs(point.speed) / maxSpeed))
    const drift = point.speed * 5 * (1 - Math.exp(-age * 19))
    const [nx, ny] = w2s(point.x - Math.cos(point.heading) * drift, point.y - Math.sin(point.heading) * drift)
    const dx = nx - x, dy = ny - y
    const length = Math.hypot(dx, dy)
    const connected = !trail[i + 1]?.gap && previousTick - point.tick <= 10 && previousSpeed * point.speed > 0 && length < beam * 5
    if (connected && !point.gap && length < beam * .28 && i > 0 && previousTick - point.tick < 7) continue
    previousTick = point.tick
    previousSpeed = point.speed
    x = nx
    y = ny
    if (!connected || length < .01) continue

    const spread = Math.sqrt(age)
    const extent = Math.max(beam * (1.12 + spread), length * 2.15)
    const alpha = Math.min(1, 3 * length / extent) * power * (1 - age) ** 2.7
    if (alpha < .018) continue
    const cx = x - dx * .5, cy = y - dy * .5
    const radius = extent + beam * 4
    if (cx < -radius || cy < -radius || cx > batch.width + radius || cy > batch.height + radius) continue
    const angle = Math.atan2(dy, dx)
    const seed = point.tick % 997
    // A translucent aerated core and two diverging, broken shoulders.
    batch.add(seed, alpha * .69, cx, cy, angle, extent * 1.42, beam * (.68 + spread * 2))
    if (beam < 4) continue
    for (const side of [-1, 1]) {
      const jitter = deterministic01(seed, side, 4) - .5
      const offset = side * beam * (.13 + spread * .48 + age * 1.6 + jitter * (.13 + spread * .45))
      batch.add(seed + 2 + side, alpha * (.8 + .34 * jitter),
        cx - dy / length * offset, cy + dx / length * offset,
        angle + side * .15 + jitter * .32, extent * (1.15 + jitter * .34), beam * (.42 + spread * .98))
    }
  }
}

// Bake different clusters once. Every edge fades to transparent before the sprite boundary.
export function buildWakeAtlas() {
  const pixels = new Uint8Array(128 * 64 * FOAM_VARIANTS * 4)
  for (let seed = 0; seed < FOAM_VARIANTS; seed++) {
    const lattice = Float32Array.from({ length: 44 * 33 }, (_, i) => deterministic01(i % 44, Math.floor(i / 44), seed))
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 128; x++) {
        const u = (x - 63.5) / 63, v = (y - 31.5) / 31
        const edge = Math.max(0, 1 - u * u - v * v)
        const cloud = noise(x / 19, y / 14, lattice) * .57 + noise(x / 8, y / 6, lattice) * .29
          + noise(x / 3, y / 2, lattice) * .14
        const grain = deterministic01(x, y, seed)
        const foam = Math.max(0, (cloud - .28) * 1.55 + (grain - .5) * .24)
        const index = ((seed * 64 + y) * 128 + x) * 4
        pixels[index] = 152 + cloud * 103
        pixels[index + 1] = 206 + cloud * 49
        pixels[index + 2] = 216 + cloud * 39
        pixels[index + 3] = Math.min(255, 255 * edge ** 1.65 * foam)
      }
    }
  }
  return pixels
}

function deterministic01(a: number, b: number, c: number): number {
  const n = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453
  return n - Math.floor(n)
}

function noise(x: number, y: number, lattice: Float32Array) {
  const ix = Math.floor(x), iy = Math.floor(y)
  const row = (j: number) => lattice[j * 44 + ix]! * (1 - x + ix) + lattice[j * 44 + ix + 1]! * (x - ix)
  return row(iy) * (1 - y + iy) + row(iy + 1) * (y - iy)
}
