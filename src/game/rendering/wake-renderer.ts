import type { ShipEntity } from '../simulation/types'

interface ProjectionContext {
  scale: number
}

type WorldToScreen = (wx: number, wy: number) => [number, number]

interface SternTrailPoint {
  x: number
  y: number
  speed: number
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
      if (Math.abs(ship.speed) > .03 && (!last || tick - last.tick >= TRAIL_RECORD_INTERVAL || last.speed * ship.speed < 0)) {
        trail.push({ x: stern.x, y: stern.y, speed: ship.speed, tick })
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
      const strength = Math.min(1, Math.abs(ship.speed) / ship.maxSpeed) ** .32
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
          const phase = tick / 38 + i / count + side * .13
          const t = phase - Math.floor(phase)
          const flare = .06 + t * (1.03 - .29 * t)
          const angle = Math.atan2(dy + ly * (1.03 - .58 * t), dx + lx * (1.03 - .58 * t))
          const width = Math.hypot(dx, dy) * 3.5 / count
          ctx.globalAlpha = strength * (1 - t) * Math.min(1, t * 16) * .95
          drawFoam(ctx, sp[i % sp.length]!, bx + dx * t + lx * flare, by + dy * t + ly * flare,
            angle, width, beam * (.29 + .52 * t))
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
    const [nx, ny] = w2s(point.x, point.y)
    const dx = nx - x, dy = ny - y
    const length = Math.hypot(dx, dy)
    const connected = previousTick - point.tick <= 10 && previousSpeed * point.speed > 0 && length < beam * 8
    // Merge tiny steps before stamping to keep the foam granular at low speeds.
    if (connected && length < beam * .29 && i > 0 && previousTick - point.tick < 7) continue
    previousTick = point.tick
    previousSpeed = point.speed
    x = nx
    y = ny
    if (!connected || length < .01) continue

    const power = Math.sqrt(Math.min(1, Math.abs(point.speed) / maxSpeed))
    const fade = (1 - age) ** 1.6
    const turbulence = Math.sqrt(age)
    const width = beam * (.34 + turbulence * .62)
    const extent = Math.max(beam * (.73 + turbulence * .6), length * 1.85)
    const alpha = Math.min(1, 3.8 * length / extent) * power * fade
    const angle = Math.atan2(dy, dx)
    const cx = x - dx * .5, cy = y - dy * .5
    const seed = point.tick % 997
    ctx.globalAlpha = alpha * .37
    drawFoam(ctx, sprites[seed % sprites.length]!, cx, cy, angle, extent * 1.45, width * 1.55)
    for (const side of [-1, 1]) {
      const jitter = deterministic01(seed, side, 4) - .5
      const offset = side * beam * (.10 + turbulence * .43 + jitter * (.1 + .35 * turbulence))
      ctx.globalAlpha = alpha * (.93 + .14 * jitter)
      drawFoam(ctx, sprites[(seed + 2 + side) % sprites.length]!,
        cx - dy / length * offset, cy + dx / length * offset,
        angle + jitter * .48, extent * (1 + jitter * .35), width)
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
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 128; x++) {
        const u = (x - 63.5) / 63, v = (y - 31.5) / 31
        const edge = Math.max(0, 1 - u * u - v * v)
        const ripples = Math.sin(13 * u + seed + Math.sin(v * 8)) + Math.cos(16 * v + seed + Math.sin(u * 7))
        const grain = deterministic01(x, y, seed)
        const foam = Math.max(0, .21 + ripples * .31 + grain ** 5 * 1.38)
        const index = (y * 128 + x) * 4
        image.data[index] = 182 + grain * 73
        image.data[index + 1] = 225 + grain * 30
        image.data[index + 2] = 240 + grain * 15
        image.data[index + 3] = 255 * edge ** 1.7 * foam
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
