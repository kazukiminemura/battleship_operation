import { roundRect } from './canvas-utils'
import type { ChaseCamera } from './chase-camera'
import { drawChaseShell } from './chase-shell'
import { drawOrdnance, ordnanceKind } from './chase-ordnance'
import { ballisticProfile } from '../simulation/gun-profiles'
import { drawChannel } from './energy-channel'
import { specialVisual } from './special-visuals'
import { specialShot, visualTrace } from './attack-style'
import { isAnchoredMine, mineKind } from '../simulation/mines'
import { drawMine } from './mine-art'
import { isDepthCharge } from '../simulation/depth-charge'
import { chargeHeight, drawDepthCharge } from './depth-charge-art'
import type { ProjectileEntity } from '../simulation/types'
import { worldUnitsPerMetre, type ShipShapeClass } from '../data/ship-dimensions'
import { caliberMm, drawMunition, drawExhaust, drawBubbleWake, isLightGun, munitionDimensions } from './munition-art'

export interface ProjectionContext { scale: number, tiltFactor?: number, chase?: ChaseCamera, night?: boolean }
export type WorldToScreen = (wx: number, wy: number) => [number, number]

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

function smoothstep(t: number) {
  const x = clamp01(t)
  return x * x * (3 - 2 * x)
}

function altitude(proj: ProjectileEntity, p: number) {
  if (proj.weaponType === 'torpedo') return 0
  const start = proj.launchPos?.z ?? 0
  if (proj.aircraftOnly) return start + proj.vel.z * proj.initialLifetime * p
  if (proj.weaponId === 'weapon.aircraft.bomb') return (proj.launchPos?.z ?? 150) * (1 - p * p)
  const end = proj.targetPos?.z ?? 0
  const baseline = start * (1 - p) + end * p
  if (proj.weaponType === 'aa' && end > 0) return baseline

  // Short shots use a lower arc. Only altitude is cosmetic; the horizontal
  // path must follow the actual round, including spread and range limits.
  const range = Math.hypot(proj.vel.x, proj.vel.y) * proj.initialLifetime
  const peak = Math.min(proj.maxHeight, range * (isLightGun(proj.weaponId) ? .055 : .24))
  if (proj.weaponType === 'missile' && !proj.weaponId?.includes('rocket')) {
    if (proj.weaponId?.includes('.sam.')) return baseline + peak * 4 * p * (1 - p)
    const climb = Math.min(peak, range * .072)
    const cruise = Math.min(climb, 27)
    return baseline + smoothstep(p / .16) * (climb + (cruise - climb) * smoothstep((p - .16) / .32))
      * (1 - smoothstep((p - .88) / .12))
  }
  return baseline + peak * 4 * p * (1 - p)
}

export function projectileWorldPoint(proj: ProjectileEntity, progress: number) {
  const p = clamp01(progress)
  const elapsed = proj.initialLifetime - proj.lifetime
  const dt = p * proj.initialLifetime - elapsed
  let x = proj.pos.x + proj.vel.x * dt, y = proj.pos.y + proj.vel.y * dt
  let barrelHeight: number | undefined
  if (proj.bore && proj.launchPos) {
    // Begin exactly on the elevated bore, then blend into the simulated
    // spread. Both position corrections vanish at the original impact.
    const { direction } = proj.bore
    const origin = proj.bore.visualOrigins?.[0] ?? proj.bore.origin
    const speed = Math.hypot(proj.vel.x, proj.vel.y)
    const fade = 1 - p * p
    const curve = proj.initialLifetime * p * (1 - p)
    x += (origin.x - proj.launchPos.x) * fade + (speed * direction.x - proj.vel.x) * curve
    y += (origin.y - proj.launchPos.y) * fade + (speed * direction.y - proj.vel.y) * curve
    barrelHeight = origin.z + direction.z * speed * curve + ((proj.targetPos?.z ?? 0) - origin.z) * p * p
  }
  const height = proj.weaponType === 'torpedo' && isDepthCharge(proj.weaponId)
    ? chargeHeight(proj, p) : Math.max(0, barrelHeight ?? altitude(proj, p))
  return { x, y, z: height }
}

export function projectileVisualPoint(iso: ProjectionContext, w2s: WorldToScreen, proj: ProjectileEntity, progress: number) {
  const { x, y, z: height } = projectileWorldPoint(proj, progress)
  const [sx, sy] = w2s(x, y)
  if (iso.chase) {
    const [hx, hy] = iso.chase.project(x, y, height)
    return { sx, sy, hx, hy, heightPx: sy - hy }
  }
  const heightPx = height * iso.scale
  return { sx, sy, hx: sx, hy: sy - heightPx, heightPx }
}

export function projectilePixelSize(proj: ProjectileEntity, shape: ShipShapeClass, scale: number, forwardScale: number) {
  const metres = munitionDimensions(proj)
  const units = worldUnitsPerMetre(shape)
  return {
    length: metres.length * units * forwardScale,
    diameter: metres.diameter * units * scale * Math.SQRT2,
  }
}

// At tactical zoom even a battleship shell projects to a fraction of a pixel.
export function shellDisplaySize(mm: number, length: number, diameter: number) {
  const width = Math.max(diameter, 1 + 10 * (mm / 1000) ** .9)
  return { diameter: width, length: Math.max(length, width * 2.9) }
}

export function renderProjectile(ctx: CanvasRenderingContext2D, iso: ProjectionContext, w2s: WorldToScreen,
  proj: ProjectileEntity, shape: ShipShapeClass = 'destroyer', hostile = false, modelled = false): void {
  const life = Math.max(1, proj.initialLifetime)
  const age = Math.max(0, life - proj.lifetime)
  const p = clamp01(age / life)
  const id = proj.weaponId ?? ''
  const trace = visualTrace(id)
  if (iso.chase && !trace && !specialShot(id) && !id.includes('yukimura.') && !isDepthCharge(id) && !mineKind(id)) {
    const kind = ordnanceKind(proj.weaponType, id)
    const units = worldUnitsPerMetre(shape)
    if (kind) {
      return drawOrdnance(ctx, iso.chase, proj, kind, age, units, !!iso.night, hostile, tick => {
        const point = projectileWorldPoint(proj, tick / life)
        // Older launchers specify only the waterline. Lift their exhaust
        // to deck level at ignition, fading into the existing flight path.
        if (kind !== 'torpedo' && kind !== 'bomb' && !proj.launchPos?.z) {
          point.z += 12 * (1 - smoothstep(tick / Math.min(18, life)))
        }
        return point
      })
    }
    if (proj.weaponType === 'gun' || proj.weaponType === 'secondary') {
      const profile = ballisticProfile(id)
      const diameter = profile ? profile.caliber / 1000 : munitionDimensions(proj).diameter
      return drawChaseShell(ctx, iso.chase, age, diameter, units, profile?.shellType ?? 'HE', hostile,
        tick => projectileWorldPoint(proj, tick / life), modelled)
    }
  }
  const head = projectileVisualPoint(iso, w2s, proj, p)
  const { sx, sy, hx, hy, heightPx } = head
  const margin = 60 + iso.scale * 900
  if (hx < -margin || hy < -margin || hx > ctx.canvas.width + margin || hy > ctx.canvas.height + margin) return
  const prev = projectileVisualPoint(iso, w2s, proj, (age - 1) / life)
  const next = projectileVisualPoint(iso, w2s, proj, (age + 1) / life)
  const angle = Math.atan2(next.hy - prev.hy, next.hx - prev.hx)
  if (trace) {
    // Preserve height and the actual head position of older travelling energy rounds.
    const tail = projectileVisualPoint(iso, w2s, proj, (age - 6) / life)
    return drawChannel(ctx, tail.hx, tail.hy, hx, hy, trace === 'beam', 1, age, 1, false, specialVisual(id))
  }
  if (isDepthCharge(id)) {
    ctx.save()
    ctx.translate(sx, sy)
    drawDepthCharge(ctx, id, angle, p, heightPx, iso.scale)
    ctx.restore()
    return
  }
  const mine = proj.weaponType === 'torpedo' && mineKind(id)
  if (mine) {
    ctx.save()
    ctx.translate(sx, sy)
    const armed = isAnchoredMine(proj)
    if (!armed) {
      ctx.save()
      ctx.rotate(angle)
      drawBubbleWake(ctx, Math.hypot(hx - prev.hx, hy - prev.hy), age, 1, 4)
      ctx.restore()
    }
    drawMine(ctx, proj, mine, iso, armed, hostile)
    ctx.restore()
    return
  }
  if (id.includes('yukimura.')) {
    const trail = projectileVisualPoint(iso, w2s, proj, p - .1)
    if (id.includes('snowball')) return renderSnowball(ctx, sx, sy, hx, hy, trail.hx, trail.hy, angle, heightPx)
    if (id.includes('marshmallow')) return renderMarshmallow(ctx, sx, sy, hx, hy, trail.hx, trail.hy, angle, heightPx)
    if (id.includes('yukidaru')) return renderYukidaru(ctx, hx, hy, angle)
  }

  // Use the same projected forward axis as the hull, even at launch and impact.
  const velocity = Math.hypot(proj.vel.x, proj.vel.y)
  const travel = velocity * (Math.min(life, age + 1) - Math.max(0, age - 1))
  const scale = travel > 0 ? Math.hypot(next.sx - prev.sx, next.sy - prev.sy) / travel : iso.scale
  const physical = projectilePixelSize(proj, shape, iso.scale, scale)
  const caliber = proj.weaponType === 'gun' ? caliberMm(id) : 0
  const { length, diameter } = caliber
    ? shellDisplaySize(caliber, physical.length, physical.diameter) : physical
  if ((proj.weaponType === 'missile' && specialShot(id) !== 'balloon') || id.includes('.sam.')) {
    drawExhaust(ctx, age, Math.max(.8, diameter / 2), (tick) => projectileVisualPoint(iso, w2s, proj, tick / life))
  }
  ctx.save()
  if (heightPx > 3 && proj.weaponType !== 'aa') {
    ctx.fillStyle = 'rgba(7,20,23,.24)'
    ctx.beginPath()
    ctx.ellipse(sx, sy, length / 2, diameter / 2, angle, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.translate(hx, hy)
  ctx.rotate(angle)
  const speed = Math.hypot(hx - prev.hx, hy - prev.hy)
  if (proj.weaponType === 'torpedo') drawBubbleWake(ctx, speed, age, Math.max(.5, diameter / 2), length / 2)
  drawMunition(ctx, proj, length, diameter, speed, age)
  ctx.restore()
}

function renderSnowball(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  hx: number,
  hy: number,
  thx: number,
  thy: number,
  angle: number,
  arcPx: number,
): void {
  if (arcPx > 3) {
    ctx.beginPath()
    ctx.ellipse(sx, sy, 5.5, 2, 0, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(0,0,0,0.12)'
    ctx.fill()
  }

  ctx.beginPath()
  ctx.moveTo(thx, thy)
  ctx.lineTo(hx, hy)
  ctx.strokeStyle = 'rgba(226,242,255,0.34)'
  ctx.lineWidth = 2
  ctx.stroke()

  ctx.save()
  ctx.translate(hx, hy); ctx.rotate(angle)
  const grad = ctx.createRadialGradient(-2, -2, 1, 0, 0, 7)
  grad.addColorStop(0, '#ffffff')
  grad.addColorStop(0.62, '#f8fafc')
  grad.addColorStop(1, '#cbd5e1')
  ctx.beginPath()
  ctx.arc(0, 0, 6.2, 0, Math.PI * 2)
  ctx.fillStyle = grad
  ctx.fill()
  ctx.strokeStyle = '#e2e8f0'
  ctx.lineWidth = 1
  ctx.stroke()
  for (const [dx, dy, r] of [[-2.6, 1.3, 1.1], [1.8, -1.6, 0.9], [2.7, 1.7, 0.7]] as const) {
    ctx.beginPath()
    ctx.arc(dx, dy, r, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(148,163,184,0.28)'
    ctx.fill()
  }
  ctx.restore()
}

function renderMarshmallow(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  hx: number,
  hy: number,
  thx: number,
  thy: number,
  angle: number,
  arcPx: number,
): void {
  if (arcPx > 3) {
    ctx.beginPath()
    ctx.ellipse(sx, sy, 4.5, 1.6, 0, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(0,0,0,0.12)'
    ctx.fill()
  }

  ctx.beginPath()
  ctx.moveTo(thx, thy)
  ctx.lineTo(hx, hy)
  ctx.strokeStyle = 'rgba(255,255,255,0.36)'
  ctx.lineWidth = 1.5
  ctx.stroke()

  ctx.save()
  ctx.translate(hx, hy); ctx.rotate(angle)
  ctx.fillStyle = '#fff7ed'
  roundRect(ctx, -6.5, -3.6, 13, 7.2, 3.4)
  ctx.fill()
  ctx.strokeStyle = '#fed7aa'
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.beginPath()
  ctx.ellipse(-2.2, -1.1, 2.4, 0.8, 0, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(255,255,255,0.72)'
  ctx.fill()
  ctx.restore()
}

function renderYukidaru(
  ctx: CanvasRenderingContext2D,
  hx: number,
  hy: number,
  angle: number,
): void {
  ctx.save()
  ctx.translate(hx, hy)
  ctx.rotate(angle)

  // Water wake trail
  ctx.strokeStyle = 'rgba(160,215,255,0.50)'
  ctx.lineWidth = 3.5
  ctx.beginPath()
  ctx.moveTo(-5, 0)
  ctx.lineTo(-14, 0)
  ctx.stroke()

  // Barrel body with wood grain gradient
  const grad = ctx.createLinearGradient(-7.5, 0, 7.5, 0)
  grad.addColorStop(0,   '#5C3317')
  grad.addColorStop(0.3, '#8B5E3C')
  grad.addColorStop(0.7, '#8B5E3C')
  grad.addColorStop(1,   '#5C3317')
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.ellipse(0, 0, 7.5, 5, 0, 0, Math.PI * 2)
  ctx.fill()

  // Metal hoops
  ctx.strokeStyle = '#1e1828'
  ctx.lineWidth = 1.5
  for (const xPos of [-5, 0, 5] as const) {
    const ry = Math.sqrt(Math.max(0, 25 - (xPos * 5 / 7.5) ** 2)) * 0.82
    ctx.beginPath()
    ctx.ellipse(xPos, 0, 1.4, ry, 0, 0, Math.PI * 2)
    ctx.stroke()
  }

  // Snow mound on top
  ctx.fillStyle = 'rgba(228,243,255,0.92)'
  ctx.beginPath()
  ctx.ellipse(-0.5, -2.1, 3.8, 1.5, -0.18, 0, Math.PI * 2)
  ctx.fill()

  ctx.restore()
}
