import { traceFor } from '../data/extended-weapons'
import { visualTrace } from './attack-style'
import type { CombatEvent, Vec3 } from '../simulation/types'
import type { WorldToScreen } from './projectile-renderer'

export const pulseTravelTicks = 3

// Instant hits need a short visual transit. Travelling rounds already have world positions.
export function renderEnergyImpacts(ctx: CanvasRenderingContext2D, w2s: WorldToScreen, events: CombatEvent[], tick: number) {
  for (const event of events) {
    const age = tick - event.tick
    if (age < 0 || age >= pulseTravelTicks + 4 || !event.position) continue
    if (event.type === 'weapon.fired' && age < 3) {
      const style = visualTrace(event.weaponId)
      if (!style) continue
      const red = style === 'beam'
      const [x, y] = w2s(event.position.x, event.position.y)
      const target = event.targetPosition
      const [tx, ty] = target ? w2s(target.x, target.y) : [x + 1, y]
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(Math.atan2(ty - y, tx - x))
      ctx.globalCompositeOperation = 'lighter'
      glow(ctx, 0, 0, red, 24 - age * 4, .93 - age * .28)
      ctx.strokeStyle = red ? '#ff679b' : '#83f3ff'
      ctx.globalAlpha = .94 - age * .33
      ctx.lineWidth = 1.4
      ctx.beginPath()
      ctx.ellipse(4 + age * 7, 0, 5 + age, 11 + age * 4, 0, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = red ? '#ffacc6' : '#96eeff'
      ctx.beginPath()
      ctx.ellipse(8, 0, 25 + age * 4, 1.35, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
      continue
    }
    if (!event.launchPosition) continue
    // Flash colour is visual only. Only instantaneous laser events need synthetic travel.
    const trace = traceFor(event.weaponId)
    if (!trace) continue
    const beam = trace === 'beam'
    const start = event.launchPosition
    const end = event.position
    if (beam && age < pulseTravelTicks) {
      const p = (age + 1) / (pulseTravelTicks + 1)
      drawEnergyTrace(ctx, w2s, start, {
        x: start.x + (end.x - start.x) * p, y: start.y + (end.y - start.y) * p, z: 0,
      }, true, 1)
      continue
    }
    const elapsed = beam ? age - pulseTravelTicks : age
    if (elapsed < 4) {
      drawEnergyTrace(ctx, w2s, start, end, beam, (1 - elapsed / 4) ** 2)
    }
  }
}

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, beam: boolean, radius: number, alpha: number) {
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = alpha
  const halo = ctx.createRadialGradient(x, y, 0, x, y, radius)
  halo.addColorStop(0, '#ffffff')
  halo.addColorStop(.23, beam ? '#ff547a' : '#47deff')
  halo.addColorStop(1, beam ? '#ff002900' : '#003bff00')
  ctx.fillStyle = halo
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
  ctx.restore()
}

export function drawEnergyTrace(ctx: CanvasRenderingContext2D, w2s: WorldToScreen, start: Vec3, end: Vec3, beam: boolean, strength: number) {
  const [x, y] = w2s(start.x, start.y)
  const [tx, ty] = w2s(end.x, end.y)
  drawProjectedTrace(ctx, x, y, tx, ty, beam, strength)
}

export function drawProjectedTrace(ctx: CanvasRenderingContext2D, x: number, y: number, tx: number, ty: number,
  beam: boolean, strength: number) {
  const length = Math.min(beam ? 42 : 64, Math.hypot(tx - x, ty - y))
  const radius = beam ? 3 : 4.5
  ctx.save()
  ctx.translate(tx, ty)
  ctx.rotate(Math.atan2(ty - y, tx - x))
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = strength
  if (length > 0) {
    const tail = ctx.createLinearGradient(-length, 0, 0, 0)
    tail.addColorStop(0, beam ? '#ff003300' : '#153bff00')
    tail.addColorStop(.65, beam ? '#ff174cb0' : '#007bffc0')
    tail.addColorStop(1, beam ? '#ffbadd' : '#8cffff')
    ctx.fillStyle = tail
    ctx.beginPath()
    ctx.moveTo(-length, 0)
    ctx.lineTo(0, -radius)
    ctx.lineTo(0, radius)
    ctx.fill()
    ctx.strokeStyle = beam ? '#ffbdcd' : '#acfaff'
    ctx.lineWidth = beam ? 1.25 : 1.8
    ctx.beginPath()
    ctx.moveTo(-length * .81, 0)
    ctx.lineTo(0, 0)
    ctx.stroke()
    if (length > 20) {
      ctx.strokeStyle = beam ? '#ff376fba' : '#6be1ffbe'
      ctx.lineWidth = 1.1
      ctx.beginPath()
      ctx.ellipse(-length * .33, 0, radius * .6, radius * 1.82, 0, 0, Math.PI * 2)
      ctx.stroke()
    }
    if (!beam) {
      ctx.strokeStyle = '#439aff99'
      ctx.lineWidth = 1.5
      for (const side of [-1, 1]) {
        ctx.beginPath()
        ctx.moveTo(-length * .68, side * 6)
        ctx.lineTo(-length * .12, side * 3)
        ctx.stroke()
      }
    }
  }
  glow(ctx, 0, 0, beam, radius * 3.8, strength * .8)
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.ellipse(-radius, 0, radius * 1.7, radius * .68, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}
