import { traceFor } from '../data/extended-weapons'
import type { CombatEvent, Vec3 } from '../simulation/types'
import type { WorldToScreen } from './projectile-renderer'

export const pulseTravelTicks = 3

// Instant hits need a short visual transit. Travelling rounds already have world positions.
export function renderEnergyImpacts(ctx: CanvasRenderingContext2D, w2s: WorldToScreen, events: CombatEvent[], tick: number) {
  for (const event of events) {
    const age = tick - event.tick
    if (age < 0 || age >= pulseTravelTicks + 4 || !event.position) continue
    const trace = traceFor(event.weaponId)
    if (!trace) continue
    const beam = trace === 'beam'
    if (event.type === 'weapon.fired' && age < 3) {
      const [x, y] = w2s(event.position.x, event.position.y)
      glow(ctx, x, y, beam, 17 - age * 4, .85 - age * .3)
    }
    if (!event.launchPosition) continue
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
