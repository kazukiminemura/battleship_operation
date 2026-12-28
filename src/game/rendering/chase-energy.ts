import type { Vec3 } from '../simulation/types'
import { chaseArt } from './chase-art'
import type { ChaseCamera } from './chase-camera'

type Pen = CanvasRenderingContext2D

// Clip before perspective division. Points behind the eye otherwise project
// onto the lower HUD edge and create a false line towards the target.
export function visibleRay(camera: ChaseCamera, a: Vec3, b: Vec3) {
  const da = camera.forwardDistance(a.x, a.y), db = camera.forwardDistance(b.x, b.y)
  if (da <= 0 && db <= 0) return
  const project = (p: Vec3, depth: number) => {
    if (depth > 0) return camera.project(p.x, p.y, p.z)
    const t = da / (da - db)
    return camera.project(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t)
  }
  return { start: project(a, da), end: project(b, db) }
}

function corona(ctx: Pen, radius: number, beam: boolean) {
  const heat = ctx.createRadialGradient(0, 0, 0, 0, 0, radius)
  heat.addColorStop(0, '#ffffff')
  heat.addColorStop(.125, beam ? '#ffe6b5' : '#e1ffff')
  heat.addColorStop(.26, beam ? '#ff4220cc' : '#3ee8ffcb')
  heat.addColorStop(.55, beam ? '#ff1c154d' : '#1697ff4d')
  heat.addColorStop(1, beam ? '#ff122500' : '#0077ff00')
  ctx.fillStyle = heat
  ctx.fillRect(-radius, -radius, 2 * radius, 2 * radius)
}

export function drawDischarge(ctx: Pen, camera: ChaseCamera, pos: Vec3, beam: boolean, age: number) {
  if (camera.forwardDistance(pos.x, pos.y) <= 0) return
  const [x, y] = camera.project(pos.x, pos.y, pos.z)
  const radius = Math.max(8, Math.min(68, camera.scaleAt(pos.x, pos.y, pos.z) * 69))
  ctx.save()
  ctx.translate(x, y)
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = (1 - age / 4) ** 1.5
  corona(ctx, radius, beam)
  const { energy } = chaseArt()
  if (energy?.complete && energy.naturalWidth) {
    ctx.globalAlpha = 1 - age / 6
    ctx.drawImage(energy, age * 160, beam ? 0 : 160, 160, 160, -radius, -radius, radius * 2, radius * 2)
  }
  ctx.restore()
}

// Fragment the reflection along the moving crests; leave gaps of dark water
// between glints. Keep the reflected light below the sea contact.
export function drawReflectedPulse(ctx: Pen, x: number, y: number, radius: number, tilt: number, age: number) {
  if (age >= 7) return
  const r = Math.max(10, radius)
  ctx.save()
  ctx.translate(x, y)
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = .9 * (1 - age / 7) ** 2
  ctx.scale(2.25, .17 + tilt)
  corona(ctx, r, true)
  ctx.restore()
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.fillStyle = '#ff7243'
  for (let i = 0; i < 8; i++) {
    const u = i / 8
    const wave = Math.sin(y + i * 4.7 + age * .54)
    const width = r * (1 - u) * (.51 + .36 * wave)
    ctx.globalAlpha = .78 * (1 - age / 7) ** 2 * (1 - u)
    ctx.fillRect(x + r * wave * .38 - width / 2, y + u * r * (.65 + tilt),
      width, Math.max(.65, r * .022))
  }
  ctx.restore()
}

export function drawChaseTrace(ctx: Pen, x: number, y: number, tx: number, ty: number,
  beam: boolean, strength: number, scale = .35) {
  // The optical path stays lit during the pulse. A rail slug ionizes only
  // the air in its immediate wake, leaving the position of its head legible.
  const distance = Math.hypot(tx - x, ty - y)
  const length = beam ? distance : Math.min(distance, 165)
  const radius = Math.max(.9, Math.min(3.6, scale * 4.8))
  ctx.save()
  ctx.translate(tx, ty)
  ctx.rotate(Math.atan2(ty - y, tx - x))
  ctx.globalCompositeOperation = 'lighter'
  if (length > 0) {
    const haze = ctx.createLinearGradient(0, -radius * 8, 0, radius * 8)
    const color = beam ? '#ff2415' : '#078aff'
    haze.addColorStop(0, color + '00')
    haze.addColorStop(.35, color + '26')
    haze.addColorStop(.5, color + 'f0')
    haze.addColorStop(.65, color + '26')
    haze.addColorStop(1, color + '00')
    ctx.globalAlpha = strength * .84
    ctx.fillStyle = haze
    if (beam) ctx.fillRect(-length, -radius * 8, length, radius * 16)
    else {
      ctx.beginPath()
      ctx.moveTo(-length, 0)
      ctx.lineTo(0, -radius * 8)
      ctx.lineTo(0, radius * 8)
      ctx.fill()
    }
    const core = ctx.createLinearGradient(-length, 0, 0, 0)
    core.addColorStop(0, beam ? '#ffd98b' : '#26abff00')
    core.addColorStop(.67, beam ? '#ff8863' : '#44cdffac')
    core.addColorStop(1, '#ffffff')
    ctx.strokeStyle = core
    ctx.lineWidth = radius
    ctx.beginPath()
    ctx.moveTo(-length, 0)
    ctx.lineTo(0, 0)
    ctx.stroke()
  }
  ctx.globalAlpha = strength
  corona(ctx, 5 + radius * 4, beam)
  ctx.restore()
}
