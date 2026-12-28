import type { Vec3 } from '../simulation/types'
import type { ChaseCamera } from './chase-camera'

export const maxSmokeTicks = 48

type GunfireSheets = { flash: HTMLImageElement; smoke: HTMLImageElement | OffscreenCanvas }

export function drawChaseGunfire(
  ctx: CanvasRenderingContext2D, chase: ChaseCamera, sheets: GunfireSheets, pos: Vec3,
  direction: Vec3 | undefined, target: Vec3 | undefined, mm: number, age: number, seed: number, volumetric = false,
) {
  const power = Math.min(1, mm / 460)
  const t = age / (24 + (maxSmokeTicks - 24) * power)
  if (t >= 1 || chase.forwardDistance(pos.x, pos.y) <= 0) return
  const scale = chase.scaleAt(pos.x, pos.y, pos.z)
  const size = Math.min(205 / scale, 50 + power * 132)
  const width = Math.max(12, size * scale)
  if (width < 20 && age >= 6) return
  const [x, y] = chase.project(pos.x, pos.y, pos.z)
  if (x < -width || x > ctx.canvas.width + width || y < -width || y > ctx.canvas.height + width) return
  // Fixed guns and coastal batteries can have a target without a turret pose.
  const bearing = !direction && target ? Math.atan2(target.y - pos.y, target.x - pos.x) : 0
  const d = direction ?? { x: Math.cos(bearing), y: Math.sin(bearing), z: 0 }
  ctx.save()
  if (width >= 20 && age > 0) {
    // The leading gases slow down while the wake rises and rolls outward.
    // Keep the clouds in the world so the ship can sail through its own smoke.
    const spread = Math.sqrt(t)
    const jet = 1 - (1 - t) ** 6
    const count = width >= 55 ? 4 : 2
    for (let i = 0; i < count; i++) {
      const jitter = Math.sin(seed * 73.4 + i * 4.1)
      const forward = size * (.07 + (.83 - i * .245 + jitter * .11) * jet)
      const cross = size * ((i % 2 ? 1 : -1) * (.015 + .11 * i) + .17 * jitter) * jet
      const wx = pos.x + forward * d.x - cross * d.y
      const wy = pos.y + forward * d.y + cross * d.x
      const wz = pos.z + forward * d.z + size * t * (.39 + jitter * .22)
      const [cx, cy] = chase.project(wx, wy, wz)
      const radius = size * chase.scaleAt(wx, wy, wz) * (.065 + spread * (.26 - .028 * i + .075 * jitter))
      ctx.globalAlpha = (volumetric ? .39 : .74) * Math.min(1, age / 4) * (1 - t) ** 1.32
      const tile = sheets.smoke.height
      ctx.drawImage(sheets.smoke, (i + seed) % 4 * tile, 0, tile, tile,
        cx - radius * 1.22, cy - radius * 1.22, radius * 2.44, radius * 2.44)
    }
  }
  if (age < 6) {
    // Project the blast axis as well as its origin. A volley fired away
    // from the eye shows a short, round core; broadsides show the full jet.
    ctx.translate(x, y)
    ctx.globalAlpha = .32 * (1 - age / 6) ** 2
    const r = width * .38
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
    glow.addColorStop(0, '#fffff2')
    glow.addColorStop(.17, '#ffce6aee')
    glow.addColorStop(.46, '#ff721c44')
    glow.addColorStop(1, '#ff550000')
    ctx.fillStyle = glow
    ctx.fillRect(-r, -r, 2 * r, 2 * r)
    for (let side = 0; side < (width >= 35 ? 3 : 1); side++) {
      // Side jets vent outward on either side of the barrel axis.
      const forward = size * (side ? .18 + .08 * Math.sin(seed + side) : .64)
      const cross = side === 0 ? 0 : size * (side === 1 ? .22 : -.22)
      const [fx, fy] = chase.project(pos.x + forward * d.x - cross * d.y, pos.y + forward * d.y + cross * d.x,
        pos.z + forward * d.z)
      const projected = Math.hypot(fx - x, fy - y)
      const height = width * (side ? .52 : .87)
      const length = Math.max(height * .85, Math.min(height * 2.75, projected / .4))
      ctx.save()
      ctx.rotate(Math.atan2(fy - y, fx - x))
      if (!side) ctx.globalCompositeOperation = 'screen'
      ctx.globalAlpha = (side ? .43 : .88) * (1 - age / 6)
      const frame = Math.min(6, age + side)
      ctx.drawImage(sheets.flash, frame % 4 * 224, Math.floor(frame / 4) * 128, 224, 128,
        -length / 4, -height / 2, length, height)
      if (!side && age < 4) {
        ctx.globalCompositeOperation = 'lighter'
        ctx.globalAlpha = .48 * (1 - age / 4)
        ctx.translate(length * .19, 0)
        ctx.scale(length / width * .65, .32)
        ctx.fillRect(-r, -r, 2 * r, 2 * r)
      }
      ctx.restore()
    }
  }
  ctx.restore()
}
