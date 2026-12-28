import type { ProjectileEntity, Vec3 } from '../simulation/types'
import type { ChaseCamera } from './chase-camera'
import { chaseArt, moonlitSheet } from './chase-art'
import { flightColumn, flightPose, type FlightPath } from './chase-flight'
import { drawTorpedoWake } from './chase-wake'
import { munitionDimensions } from './munition-art'

// Row order in build_flight.py. The tail and nose lie 56 px either side
// of the centre in the broadside frame, inside a 128 by 64 px cell.
const rows = { cruise: 0, rocket: 1, sam: 2, torpedo: 3, bomb: 4 }
type Body = keyof typeof rows
type Pen = CanvasRenderingContext2D

export function ordnanceKind(type: ProjectileEntity['weaponType'], id: string): Body | undefined {
  if (id === 'weapon.aircraft.bomb') return 'bomb'
  if (type === 'torpedo') return 'torpedo'
  if (id.includes('.sam.')) return 'sam'
  if (type === 'missile') return id.includes('rocket') ? 'rocket' : 'cruise'
}

function exhaust(ctx: Pen, chase: ChaseCamera, at: FlightPath, age: number, night: boolean, scale: number) {
  const { smoke } = chaseArt()
  if (!smoke?.complete || !smoke.naturalWidth) return
  const sheet = night ? moonlitSheet(smoke) : smoke
  const tile = sheet.height
  // Sample fixed emission ticks so the smoke hangs along the climb and
  // settles behind the missile even when the camera turns.
  const step = scale < .25 ? 4 : 2
  ctx.save()
  let previous: [number, number] | undefined
  for (let i = Math.max(0, Math.ceil((age - 42) / step) * step); i < age; i += step) {
    const p = at(i)
    if (chase.forwardDistance(p.x, p.y) <= 0) continue
    const t = (age - i) / 42
    const wind = Math.sin(i * 1.3) * t
    const [x, y] = chase.project(p.x + 7 * wind, p.y + 10 * t, p.z + t * (14 + 6 * wind))
    const r = Math.min(62, (8 + 25 * t) * chase.scaleAt(p.x, p.y, p.z)) + 1
    const dx = previous ? x - previous[0] : 0, dy = previous ? y - previous[1] : 0
    previous = [x, y]
    // Lay each wisp along the local trajectory, overlapping its neighbours
    // even on the steep ascent of a fast rocket.
    const span = r + Math.min(64, Math.hypot(dx, dy)) * .85
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(Math.atan2(dy, dx))
    ctx.globalAlpha = (.41 + .16 * Math.max(0, 1 - i / 10)) * (1 - t) ** 1.6
    ctx.drawImage(sheet, (i / step) % 4 * tile, 0, tile, tile, -span, -r, 2 * span, 2 * r)
    ctx.restore()
  }
  ctx.restore()
}

function engine(ctx: Pen, radius: number, reach: number, hostile: boolean) {
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.scale(radius, radius)
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  glow.addColorStop(0, '#fffef1')
  glow.addColorStop(.18, '#ffd897')
  glow.addColorStop(.4, hostile ? '#ff3003b0' : '#ff7210a0')
  glow.addColorStop(1, '#ff411000')
  ctx.fillStyle = glow
  ctx.fillRect(-1, -1, 2, 2)
  // The nozzle looks circular from astern. At an oblique angle the
  // hot exhaust tapers away from the body along its projected axis.
  if (reach > .1) {
    ctx.scale(reach, .32)
    ctx.fillRect(-1, -1, 1, 2)
  }
  ctx.restore()
}

export function drawRocketLaunch(ctx: Pen, chase: ChaseCamera, pos: Vec3, target: Vec3 | undefined,
  age: number, night: boolean) {
  if (chase.forwardDistance(pos.x, pos.y) <= 0) return
  const z = pos.z || 12
  const [x, y] = chase.project(pos.x, pos.y, z)
  const size = Math.min(74, 44 * chase.scaleAt(pos.x, pos.y, z))
  if (size < 2 || x < -size || x > ctx.canvas.width + size || y < -size || y > ctx.canvas.height + size) return
  const [tx, ty] = target ? chase.project(target.x, target.y, target.z) : [x, y - 1]
  const { smoke } = chaseArt()
  const t = age / 12
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(Math.atan2(ty - y, tx - x))
  if (smoke?.complete && smoke.naturalWidth) {
    const sheet = night ? moonlitSheet(smoke) : smoke
    const tile = sheet.height
    const r = size * (.36 + Math.sqrt(t) * .64)
    ctx.globalAlpha = .7 * (1 - t)
    ctx.drawImage(sheet, tile, 0, tile, tile, -r * 1.42, -r, 2 * r, 2 * r)
  }
  if (age < 6) {
    ctx.globalAlpha = (1 - age / 6) ** 2
    engine(ctx, size * .58, 2, false)
  }
  ctx.restore()
}

export function drawOrdnance(ctx: Pen, chase: ChaseCamera, proj: ProjectileEntity, kind: Body, age: number,
  units: number, night: boolean, hostile: boolean, at: FlightPath) {
  const pose = flightPose(ctx, chase, age, at)
  if (!pose) return
  const { x, y, angle, scale, aspect } = pose
  const { ordnance } = chaseArt()
  const column = flightColumn(aspect)
  const transverse = Math.sin(column * Math.PI / 12)
  const length = munitionDimensions(proj).length * units * scale
  const span = Math.min(82, Math.sqrt(42 + length * (length + 32))) * 128 / 112
  const powered = kind !== 'torpedo' && kind !== 'bomb'
  if (powered) exhaust(ctx, chase, at, age, night, scale)
  ctx.save()
  if (kind === 'torpedo') drawTorpedoWake(ctx, chase, proj, age, night, hostile)
  ctx.translate(x, y)
  ctx.rotate(angle)
  if (kind === 'torpedo') ctx.globalAlpha = hostile ? .95 : .75
  if (ordnance?.complete && ordnance.naturalWidth) {
    ctx.drawImage(ordnance, 128 * column, 64 * rows[kind], 128, 64, -span / 2, -span / 4, span, span / 2)
  } else {
    ctx.fillStyle = '#e7e4d9'
    ctx.fillRect(-span * .3, -1, span * .6, 2)
  }
  if (powered) {
    ctx.translate(-span * 56 / 128 * transverse, 0)
    ctx.globalAlpha = Math.min(1, 1 + .75 * aspect)
    const boost = Math.max(0, 1 - age / 16)
    engine(ctx, 3 + span * (.18 + boost * .14), transverse * (2.6 + boost), hostile)
  }
  ctx.restore()
}
