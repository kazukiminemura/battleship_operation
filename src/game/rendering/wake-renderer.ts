import { MOVEMENT_SCALE } from '../simulation/movement'
import type { ShipEntity } from '../simulation/types'

interface ProjectionContext {
  scale: number
}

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
export type WaterlinePoint = (ship: ShipEntity, longitudinal: number, lateral?: number) => { x: number; y: number } | undefined

export class ShipWakeRenderer {
  private trails = new Map<string, SternTrailPoint[]>()
  private sprites: OffscreenCanvas[] | null = null
  private lastRecordedTick = -1

  update(ships: ShipEntity[], tick: number, waterline: WaterlinePoint): void {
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
        const expected = last ? (tick - last.tick) * MOVEMENT_SCALE * Math.max(Math.abs(ship.speed), Math.abs(last.speed)) : 0
        const gap = !last || last.speed * ship.speed < 0 || distance > expected * 2 + 5 ||
          Math.cos(ship.angle - last.heading) < .9
        if (gap || tick - last.tick >= TRAIL_RECORD_INTERVAL) {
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
    ctx: CanvasRenderingContext2D,
    _iso: ProjectionContext,
    w2s: WorldToScreen,
    ships: ShipEntity[],
    tick: number,
    waterline: WaterlinePoint,
  ): void {
    if (!this.sprites) this.sprites = buildWakeSprites()
    const sp = this.sprites

    ctx.save()
    ctx.globalCompositeOperation = 'screen'

    for (const ship of ships) {
      const direction = ship.speed < 0 ? -1 : 1
      const stern = waterline(ship, -.5 * direction)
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
      if (trail) drawSternTrail(ctx, sp, w2s, trail, tick, beam, ship.maxSpeed, sx, sy, ship.speed)
      if (Math.abs(ship.speed) <= .03) continue

      // Follow the projected hull axes, including foreshortening on the far side.
      for (const side of [-1, 1]) {
        const dx = (sx - bx) * .29
        const dy = (sy - by) * .29
        const lx = (tx - px) * side
        const ly = (ty - py) * side
        const count = beam < 12 ? 4 : 9
        for (let i = 0; i < count; i++) {
          const phase = tick * (.012 + strength * .027) + i / count + side * .13
          const t = phase - Math.floor(phase)
          const flare = .06 + t * (1.03 - .29 * t)
          const angle = Math.atan2(dy + ly * (1.03 - .58 * t), dx + lx * (1.03 - .58 * t))
          const width = Math.hypot(dx, dy) * 3.5 / count
          ctx.globalAlpha = strength * (1 - t) * Math.min(1, t * 16)
          drawFoam(ctx, sp[i % sp.length]!, bx + dx * t + lx * flare, by + dy * t + ly * flare,
            angle, width, beam * (.36 + .48 * t))
        }
      }
    }
    ctx.restore()
  }
}

function drawSternTrail(
  ctx: CanvasRenderingContext2D, sprites: OffscreenCanvas[], w2s: WorldToScreen,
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
    const angle = Math.atan2(dy, dx)
    const cx = x - dx * .5, cy = y - dy * .5
    const seed = point.tick % 997
    // A translucent aerated core and two diverging, broken shoulders.
    ctx.globalAlpha = alpha * .69
    drawFoam(ctx, sprites[seed % sprites.length]!, cx, cy, angle, extent * 1.42, beam * (.68 + spread * 2))
    for (const side of [-1, 1]) {
      const jitter = deterministic01(seed, side, 4) - .5
      const offset = side * beam * (.13 + spread * .48 + age * 1.6 + jitter * (.13 + spread * .45))
      ctx.globalAlpha = alpha * (.8 + .34 * jitter)
      drawFoam(ctx, sprites[(seed + 2 + side) % sprites.length]!,
        cx - dy / length * offset, cy + dx / length * offset,
        angle + side * .15 + jitter * .32, extent * (1.15 + jitter * .34), beam * (.42 + spread * .98))
    }
  }
}

function drawFoam(
  ctx: CanvasRenderingContext2D, sprite: OffscreenCanvas, x: number, y: number,
  angle: number, width: number, height: number,
): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.drawImage(sprite, -width / 2, -height / 2, width, height)
  ctx.restore()
}

// Bake different clusters once. Every edge fades to transparent before the sprite boundary.
function buildWakeSprites(): OffscreenCanvas[] {
  return Array.from({ length: 7 }, (_, seed) => {
    const canvas = new OffscreenCanvas(128, 64)
    const ctx = canvas.getContext('2d')!
    const image = ctx.createImageData(128, 64)
    const lattice = Float32Array.from({ length: 44 * 33 }, (_, i) => deterministic01(i % 44, Math.floor(i / 44), seed))
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 128; x++) {
        const u = (x - 63.5) / 63, v = (y - 31.5) / 31
        const edge = Math.max(0, 1 - u * u - v * v)
        const cloud = noise(x / 19, y / 14, lattice) * .57 + noise(x / 8, y / 6, lattice) * .29
          + noise(x / 3, y / 2, lattice) * .14
        const grain = deterministic01(x, y, seed)
        const foam = Math.max(0, (cloud - .28) * 1.55 + (grain - .5) * .24)
        const index = (y * 128 + x) * 4
        image.data[index] = 152 + cloud * 103
        image.data[index + 1] = 206 + cloud * 49
        image.data[index + 2] = 216 + cloud * 39
        image.data[index + 3] = 255 * edge ** 1.65 * foam
      }
    }
    ctx.putImageData(image, 0, 0)
    return canvas
  })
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
