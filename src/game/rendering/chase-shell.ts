import { flightColumn, flightPose, type FlightPath } from './chase-flight'
import type { GunProfile } from '../simulation/gun-profiles'
import { chaseArt } from './chase-art'
import type { ChaseCamera } from './chase-camera'

const rows = { AP: 0, HE: 1, SAP: 2 }

// Blender renders a 4 by 2 diameter cell every 15 degrees, base to nose.
export function shellFrame(diameterPx: number, aspect: number, type: GunProfile['shellType']) {
  const column = flightColumn(aspect)
  const width = Math.min(10, Math.sqrt(1.25 + diameterPx * 17))
  return { width, column, row: rows[type], base: -1.74 * width * Math.sin(column * Math.PI / 12) }
}

export function drawChaseShell(ctx: CanvasRenderingContext2D, chase: ChaseCamera, age: number,
  metres: number, units: number, type: GunProfile['shellType'], hostile: boolean, at: FlightPath, modelled = false) {
  const pose = flightPose(ctx, chase, age, at)
  if (!pose) return
  const { x, y, scale, aspect, angle, speed } = pose
  const { width, column, row, base } = shellFrame(metres * units * scale, aspect, type)
  const bx = x + base * Math.cos(angle), by = y + base * Math.sin(angle)
  const hot = hostile ? '#ff6421' : '#ffb542'
  ctx.save()
  // Sample the actual arc, including barrel elevation and dispersion. Limit
  // exposure on close flybys and never extend the streak through the gun.
  const exposure = Math.min(age, 3 + metres * 7, 60 / Math.max(1, speed))
  const tail = at(age - exposure)
  const [tx, ty] = chase.project(tail.x, tail.y, tail.z)
  if (chase.forwardDistance(tail.x, tail.y) > 0 && Math.hypot(x - tx, y - ty) > 1 - base) {
    const mid = at(age - exposure * .5)
    const [mx, my] = chase.project(mid.x, mid.y, mid.z)
    const streak = ctx.createLinearGradient(tx, ty, bx, by)
    streak.addColorStop(0, hot + '00')
    streak.addColorStop(.6, hot + '91')
    streak.addColorStop(1, '#fffacb')
    ctx.strokeStyle = streak
    ctx.beginPath()
    ctx.moveTo(tx, ty)
    ctx.quadraticCurveTo(2 * mx - (x + tx) / 2, 2 * my - (y + ty) / 2, bx, by)
    ctx.globalAlpha = .16
    ctx.lineWidth = width * 1.7
    ctx.stroke()
    ctx.globalAlpha = .95
    ctx.lineWidth = Math.max(.85, width * .48)
    ctx.stroke()
  }
  ctx.translate(x, y)
  ctx.rotate(angle)
  const { shells } = chaseArt()
  if (!modelled && shells?.complete && shells.naturalWidth) {
    ctx.drawImage(shells, 128 * column, 64 * row, 128, 64, -2 * width, -width, 4 * width, 2 * width)
  }
  ctx.translate(base, 0)
  const radius = width * (1.05 + .72 * Math.max(0, aspect))
  // When looking at the nose, keep the warning glow but don't cover the cap.
  if (aspect < 0) ctx.globalAlpha *= 1 + .65 * aspect
  const flare = ctx.createRadialGradient(0, 0, 0, 0, 0, radius)
  flare.addColorStop(0, '#ffffff')
  flare.addColorStop(.17, '#fff9ca')
  flare.addColorStop(.31, hot + 'a9')
  flare.addColorStop(.54, hot + '39')
  flare.addColorStop(1, hot + '00')
  ctx.fillStyle = flare
  ctx.fillRect(-radius, -radius, 2 * radius, 2 * radius)
  ctx.restore()
}
