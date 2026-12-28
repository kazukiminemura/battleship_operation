import type { ShipEntity, Vec3 } from '../simulation/types'
import { shipContactDimensions } from '../simulation/ship-contact'
import { drawBlast } from './blast-art'
import type { ChaseCamera } from './chase-camera'
import type { WorldToScreen } from './ship-projection'
import { drawSurfaceFoam, drawWaterImpact } from './water-impact'

export function isBossHull(ship: ShipEntity) {
  return ship.team === 'enemy' && ship.templateId === 'hull.enemy.boss.dreadnought'
}

export const magazineTick = 18
export const bossWreckTicks = 118

// The aft charges ignite first, then the main magazine and forward guns.
// Times are simulation ticks. Offsets and diameters are fractions of hull length.
const charges = [
  [0, -.29, .24, 58], [5, -.19, .32, 63], [10, -.07, .28, 65],
  [13, .22, .23, 56], [16, .31, .23, 60], [magazineTick, .025, .69, 98],
  [23, -.16, .34, 74], [27, .16, .33, 82], [31, -.05, .39, 69],
  [37, .27, .2, 55], [42, .09, .25, 52],
] as const

export function bossFlash(age: number) {
  if (age < 0 || age >= 64) return 0
  const t = age - magazineTick
  return .55 * Math.max(0, 1 - age / 28) +
    (t < 0 ? 0 : Math.min(1, (t + 1) / 3) * (1 - t / (64 - magazineTick)) ** 2)
}

type Pen = CanvasRenderingContext2D

function glow(ctx: Pen, x: number, y: number, r: number, power: number) {
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha *= Math.min(1, power)
  const light = ctx.createRadialGradient(x, y, 0, x, y, r)
  light.addColorStop(0, '#fffbe0')
  light.addColorStop(.16, '#ffc261e0')
  light.addColorStop(.42, '#ff671348')
  light.addColorStop(1, '#fe370000')
  ctx.fillStyle = light
  ctx.fillRect(x - r, y - r, r * 2, r * 2)
  ctx.restore()
}

// Arcing fragments fall back into the sea. The orange trails cool to dark
// splinters on descent. Each fragment follows the same path on pause/replay.
function fragments(ctx: Pen, x: number, y: number, span: number, age: number, seed: number) {
  if (age < 0 || age >= 58) return
  ctx.save()
  ctx.lineCap = 'round'
  for (let i = 0; i < 64; i++) {
    const phase = i * 13.67 + seed
    const t = (age - i % 7) / (32 + 18 * Math.sin(phase))
    if (t < 0 || t >= 1) continue
    const dx = span * Math.cos(i * 2.4) * (.46 + .39 * Math.sin(i * 3.78))
    const height = span * (.18 + .16 * Math.sin(phase))
    const dy = span * .085 * Math.sin(i * 2.4)
    const arc = (p: number) => y + dy * p - 4 * p * (1 - p) * height
    const tail = Math.max(0, t - .016 - (1 - t) ** 3 * .055)
    ctx.strokeStyle = t < .35 ? '#fff4bb' : t < .64 ? '#ff9a34' : '#332521'
    ctx.lineWidth = Math.max(.85, span * (i % 6 ? .0027 : .006))
    ctx.globalAlpha = Math.min(.96, (1 - t) * 3)
    ctx.beginPath()
    ctx.moveTo(x + dx * tail, arc(tail))
    ctx.lineTo(x + dx * t, arc(t))
    ctx.stroke()
  }
  ctx.restore()
}

export function drawBossSinking(ctx: Pen, ship: ShipEntity, pos: Vec3, project: WorldToScreen,
  scale: number, tilt: number, age: number, seed: number, chase?: ChaseCamera, night = false, reduced = false) {
  if (age < 0 || age >= bossWreckTicks || (chase && chase.forwardDistance(pos.x, pos.y) <= 0)) return
  const { length, beam } = shipContactDimensions(ship)
  const [x, y] = project(pos.x, pos.y)
  const limit = ctx.canvas.height * .84
  const size = Math.min(limit, Math.max(70, length * scale))
  const margin = length * scale + size
  if (x < -margin || x > ctx.canvas.width + margin || y < -margin || y > ctx.canvas.height + margin) return
  const c = Math.cos(ship.angle), s = Math.sin(ship.angle)
  const anchor = (along: number, side = 0) => ({
    x: pos.x + c * length * along - s * beam * side,
    y: pos.y + s * length * along + c * beam * side,
  })
  const power = bossFlash(age) * (reduced ? .18 : 1)
  if (power > 0) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(1, Math.max(.13, tilt))
    glow(ctx, 0, 0, size * .75, power)
    ctx.restore()
  }
  if (age >= magazineTick) {
    drawSurfaceFoam(ctx, x, y, size * .51, (age - magazineTick) / (bossWreckTicks - magazineTick), seed, tilt)
  }
  // Project each station separately. A screen-space axis overshoots the
  // stern when the bow of a large boss is much closer to the camera.
  for (const [start, along, fraction, duration] of charges) {
    const t = (age - start) / duration
    if (t < 0 || t >= 1) continue
    const p = anchor(along)
    if (chase && chase.forwardDistance(p.x, p.y) <= 0) continue
    const [sx, sy] = project(p.x, p.y)
    const diameter = fraction * Math.min(limit, Math.max(70, length * (chase?.scaleAt(p.x, p.y) ?? scale)))
    // The hot cloud climbs clear of the deck as the two ends lift.
    const lift = Math.min(1, t * 3.5)
    const rise = diameter * (chase ? .12 + .41 * lift + .16 * t : .08 + .32 * t)
    const drift = diameter * t * (.11 + .09 * Math.cos(start))
    ctx.save()
    if (chase) {
      ctx.beginPath()
      ctx.rect(sx - diameter, sy - 2 * diameter, diameter * 2, diameter * 2 + diameter * tilt * .11)
      ctx.clip()
    }
    if (chase && start !== magazineTick) ctx.globalAlpha *= 1 - .39 * lift
    drawBlast(ctx, sx + drift, sy - rise, diameter, t, seed + start)
    ctx.restore()
    if (t < .28) glow(ctx, sx, sy - rise, diameter * .56, (1 - t / .28) * (reduced ? .1 : .62))
    if (!reduced && (start === 0 || start === magazineTick || start === 27)) {
      fragments(ctx, sx, sy - rise * .5, diameter * 1.33, age - start, seed + start)
    }
  }
  // The pressure front reaches the two ends before the bow founders.
  for (const [start, along, side, radius] of [
    [3, -.39, .38, .12], [14, .32, -.37, .09], [19, -.23, .5, .095],
    [22, .11, -.5, .061], [26, .41, .22, .13], [49, -.06, .32, .12], [60, .29, 0, .15],
  ] as const) {
    const t = (age - start) / 54
    if (t < 0 || t >= 1) continue
    const p = anchor(along, side)
    if (chase && chase.forwardDistance(p.x, p.y) <= 0) continue
    const surface = chase?.surfaceAt(p)
    const r = size * radius
    ctx.save()
    if (chase && start < 30) ctx.globalAlpha *= .84 - .45 * t
    drawWaterImpact(ctx, ...project(p.x, p.y), r, t, seed + start, start < 30 ? 'column' : 'fan',
      chase && surface ? { chase, pos: p, radius: r / surface.scale, tilt: surface.tiltFactor, night } : undefined)
    ctx.restore()
  }
}
