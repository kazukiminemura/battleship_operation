import type { BuildingEntity, ProjectileEntity } from '../simulation/types'
import type { ProjectionContext } from './projectile-renderer'
import { drawFlightBody } from './flight-art'
import { drawRocketPlume } from './munition-art'

const turn = Math.PI * 2
const entry = .8

// The carrier keeps its actual horizontal speed. Only its height is cosmetic.
export function chargeHeight(shot: ProjectileEntity, progress: number) {
  if (progress > entry) return -54 * (progress - entry) / (1 - entry)
  const p = progress / entry
  const range = Math.hypot(shot.vel.x, shot.vel.y) * shot.initialLifetime
  const apex = shot.weaponId === 'weapon.torpedo.asw.depth' ? 165 : 70
  return (shot.launchPos?.z ?? 0) * (1 - p) + Math.min(apex, range * .24) * 4 * p * (1 - p)
}

export function drawDepthCharge(ctx: CanvasRenderingContext2D, id: string, angle: number, progress: number,
  height: number, scale: number) {
  const rocket = id === 'weapon.torpedo.asw.depth'
  const heavy = id === 'weapon.torpedo.depth.ii'
  const unit = Math.max(.8, Math.min(2.5, scale * 6)) * (heavy ? 1.28 : 1)
  const sink = Math.max(0, (progress - entry) / (1 - entry))
  ctx.save()
  ctx.beginPath()
  ctx.ellipse(0, 0, unit * (5 + sink * 8), unit * (2 + sink * 3), 0, 0, turn)
  ctx.fillStyle = sink ? '#88daf23d' : '#02142366'
  ctx.fill()
  if (sink) {
    ctx.strokeStyle = '#bdfcff'
    ctx.lineWidth = 1
    ctx.stroke()
    for (let i = 0; i < 4; i++) {
      ctx.beginPath()
      ctx.arc(unit * Math.sin(i * 4) * 2, -height * i / 4, unit * .8, 0, turn)
      ctx.stroke()
    }
    ctx.globalAlpha *= 1 - sink * .8
  }
  ctx.translate(0, -height)
  ctx.rotate(angle)
  ctx.scale(unit, unit)
  if (rocket && progress < entry) drawRocketPlume(ctx, progress * 30, 19, 1.8)
  if (drawFlightBody(ctx, rocket ? 'rocket' : 'charge', rocket ? 19 : 11)) {
    ctx.restore()
    return
  }
  ctx.fillStyle = '#071b2b'
  ctx.fillRect(-5, -3, 10, 6)
  ctx.fillStyle = heavy ? '#ffc56e' : '#b5efff'
  ctx.fillRect(-4, -3, 1.5, 6)
  ctx.fillRect(2.5, -3, 1.5, 6)
  ctx.fillRect(-4, -3, 8, 1)
  if (rocket) {
    ctx.beginPath()
    ctx.moveTo(4, -3)
    ctx.lineTo(9, 0)
    ctx.lineTo(4, 3)
    ctx.fill()
  }
  ctx.restore()
}

// Both the aiming footprint and the expanding pressure front use the simulation radius.
export function drawChargeRadius(ctx: CanvasRenderingContext2D, iso: ProjectionContext, x: number, y: number,
  radius: number, age?: number) {
  const r = radius * iso.scale * Math.SQRT2
  const tilt = iso.tiltFactor ?? 1
  ctx.save()
  ctx.translate(x, y)
  ctx.beginPath()
  ctx.ellipse(0, 0, r, r * tilt, 0, 0, turn)
  if (age == null) {
    ctx.setLineDash([5, 4])
    ctx.fillStyle = '#40f5fa16'
    ctx.fill()
    ctx.strokeStyle = '#8efbff'
    ctx.lineWidth = 1.25
    ctx.stroke()
  } else {
    ctx.globalAlpha = Math.max(0, 1 - age / 23)
    ctx.globalCompositeOperation = 'screen'
    ctx.scale(1, tilt)
    const edge = r * Math.min(1, (age + 1) / 9)
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, edge)
    glow.addColorStop(0, '#adffff')
    glow.addColorStop(.62, '#008de345')
    glow.addColorStop(.92, '#51e6f3a1')
    glow.addColorStop(1, '#e7ffff')
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(0, 0, edge, 0, turn)
    ctx.fill()
  }
  ctx.restore()
}

export function drawSeabedBase(ctx: CanvasRenderingContext2D, base: BuildingEntity, x: number, y: number,
  scale: number, tilt: number) {
  const r = Math.max(17, base.radius * Math.SQRT2 * scale)
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(r, r * tilt)
  ctx.lineWidth = 1.4 / r
  ctx.strokeStyle = base.destroyed ? '#668797' : '#8ddded'
  ctx.fillStyle = '#00344cd6'
  ctx.beginPath()
  ctx.arc(0, 0, 1, 0, turn)
  ctx.fill()
  ctx.stroke()
  if (!base.destroyed) {
    for (let i = 0; i < 4; i++) {
      ctx.rotate(turn / 4)
      ctx.fillStyle = '#498698'
      ctx.fillRect(-.1, -.84, .2, .58)
      ctx.fillStyle = '#ffb071'
      ctx.fillRect(-.065, -.87, .13, .13)
    }
    ctx.fillStyle = '#206a81'
    ctx.beginPath()
    ctx.arc(0, 0, .49, 0, turn)
    ctx.fill()
    ctx.stroke()
    ctx.beginPath()
    ctx.ellipse(0, 0, .21, .49, 0, 0, turn)
    ctx.stroke()
  }
  ctx.restore()
  return y - r * tilt - 6
}
