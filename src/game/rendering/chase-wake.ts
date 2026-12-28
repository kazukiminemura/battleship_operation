import type { ProjectileEntity, Vec3 } from '../simulation/types'
import { chaseArt, moonlitSheet } from './chase-art'
import type { ChaseCamera } from './chase-camera'
import { drawSurfaceFoam } from './water-impact'

function wakeSheet(night: boolean) {
  const { wake } = chaseArt()
  if (!wake?.complete || !wake.naturalWidth) return
  return night ? moonlitSheet(wake) : wake
}

export function drawTorpedoWake(ctx: CanvasRenderingContext2D, chase: ChaseCamera, proj: ProjectileEntity,
  age: number, night: boolean, hostile: boolean) {
  const { pos, vel } = proj
  const speed = Math.hypot(vel.x, vel.y)
  const distance = age * speed
  const reach = Math.min(distance, speed * 42, 288)
  if (reach <= 8 || chase.forwardDistance(pos.x, pos.y) <= 0) return
  const dx = vel.x / speed, dy = vel.y / speed
  const scale = chase.scaleAt(pos.x, pos.y)
  const at = (behind: number, across = 0) =>
    chase.project(pos.x - dx * behind - dy * across, pos.y - dy * behind + dx * across)
  const [x, y] = at(8)
  const [tx, ty] = at(reach)
  const length = Math.hypot(tx - x, ty - y)
  if (length < 1 || Math.min(x, tx) > ctx.canvas.width + 48 || Math.max(x, tx) < -48 ||
      Math.min(y, ty) > ctx.canvas.height + 48 || Math.max(y, ty) < -48) return

  ctx.save()
  // A narrow, continuous trail still reads when individual bubbles are subpixel.
  const glow = ctx.createLinearGradient(x, y, tx, ty)
  glow.addColorStop(0, night ? '#b1dcf9' : '#f0fff8')
  glow.addColorStop(.54, night ? '#73a6ca68' : '#a8e3e572')
  glow.addColorStop(1, '#89d3e200')
  ctx.strokeStyle = glow
  ctx.globalAlpha = hostile ? .95 : .68
  ctx.lineWidth = Math.min(4, Math.max(hostile ? 1.25 : .85, 2.3 * scale))
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(tx, ty)
  ctx.stroke()
  const sheet = wakeSheet(night)
  if (sheet && length >= 5 && scale > .075) {
    // Keep each patch anchored at its emission point while the crests peel
    // away. Project its two axes independently to follow the local sea plane.
    const interval = length < 42 ? 48 : 24
    for (let d = 8 + (distance - 8) % interval; d < reach; d += interval) {
      if (chase.forwardDistance(pos.x - dx * d, pos.y - dy * d) < interval) break
      const index = Math.round((distance - d) / interval)
      const phase = index * 2.6 + (proj.launchPos?.y ?? 0)
      const ripple = Math.sin(phase) * Math.sqrt(d) * .16
      const fade = (1 - d / 292) ** 1.4 * Math.min(1, (d - 8) / 13)
      const span = Math.min(interval * .96, d, distance - d + 8)
      const width = 4 + Math.sqrt(d) * .84
      for (let side = -1; side <= 1; side++) {
        if (side && (length < 22 || d > 170)) continue
        const offset = side * (2 + d * .145) + ripple
        const half = side ? width * .72 : width
        const [cx, cy] = at(d, offset)
        const [ex, ey] = at(d - span, offset - side * span * .145)
        const [sx, sy] = at(d, offset + half)
        ctx.save()
        ctx.transform(ex - cx, ey - cy, sx - cx, sy - cy, cx, cy)
        ctx.globalAlpha = fade * (side ? .5 + .19 * Math.sin(phase + side) : .87)
        ctx.drawImage(sheet, (side ? 2 : index % 2) * 192, 0, 192, 128, -1, -1, 2, 2)
        ctx.restore()
      }
    }
  }
  ctx.restore()
}

export function drawTubeSpray(ctx: CanvasRenderingContext2D, chase: ChaseCamera, pos: Vec3,
  target: Vec3 | undefined, age: number, night: boolean) {
  if (age < 0 || age >= 12 || chase.forwardDistance(pos.x, pos.y) <= 0) return
  const { scale, tiltFactor } = chase.surfaceAt(pos)
  const t = age / 12
  const bearing = target ? Math.atan2(target.y - pos.y, target.x - pos.x) : 0
  const travel = target ? 17 * Math.sqrt(t) : 0
  const [x, y] = chase.project(pos.x + Math.cos(bearing) * travel, pos.y + Math.sin(bearing) * travel)
  const size = Math.min(42, 33 * scale)
  if (size < 2 || x < -size || x > ctx.canvas.width + size || y < -size || y > ctx.canvas.height + size) return
  ctx.save()
  ctx.globalAlpha = night ? .4 : .67
  drawSurfaceFoam(ctx, x, y, size * .84, t, pos.x + pos.y, tiltFactor)
  const sheet = wakeSheet(night)
  if (sheet) {
    const h = size * (.15 + .52 * Math.sin(Math.PI * Math.sqrt(t)))
    const w = size * (.66 + .7 * t)
    ctx.globalAlpha *= 1 - t
    ctx.drawImage(sheet, 576, 0, 192, 128, x - w / 2, y - .85 * h, w, h)
  }
  ctx.restore()
}
