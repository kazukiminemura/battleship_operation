import { traceFor } from '../data/extended-weapons'
import type { CombatEvent, Vec3 } from '../simulation/types'
import type { WorldToScreen } from './projectile-renderer'

// Keep a brief afterglow for shots that resolve between rendered frames.
export function renderEnergyImpacts(ctx: CanvasRenderingContext2D, w2s: WorldToScreen, events: CombatEvent[], tick: number) {
  for (const event of events) {
    if (!traceFor(event.weaponId) || !event.launchPosition || !event.position) continue
    const beam = traceFor(event.weaponId) === 'beam'
    const age = (tick - event.tick) / (beam ? 8 : 6)
    if (age < 0 || age >= 1) continue
    drawEnergyTrace(ctx, w2s, event.launchPosition, event.position, beam, (1 - age) ** 2)
  }
}

export function drawEnergyTrace(ctx: CanvasRenderingContext2D, w2s: WorldToScreen, start: Vec3, end: Vec3, beam: boolean, strength: number) {
  const [x, y] = w2s(start.x, start.y)
  const [tx, ty] = w2s(end.x, end.y)
  const color = beam ? '#ff2867' : '#18caff'
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(tx, ty)
  ctx.strokeStyle = color
  ctx.globalAlpha = .09 * strength
  ctx.lineWidth = beam ? 11 : 7
  ctx.stroke()
  ctx.globalAlpha = .37 * strength
  ctx.lineWidth = beam ? 4 : 2.5
  ctx.stroke()
  ctx.globalAlpha = .78 * strength
  ctx.strokeStyle = beam ? '#ffd8e5' : '#b2faff'
  ctx.lineWidth = 1
  ctx.stroke()
  const flare = ctx.createRadialGradient(tx, ty, 0, tx, ty, 13)
  flare.addColorStop(0, '#ffffff')
  flare.addColorStop(.28, color)
  flare.addColorStop(1, 'transparent')
  ctx.fillStyle = flare
  ctx.fillRect(tx - 13, ty - 13, 26, 26)
  ctx.restore()
}
