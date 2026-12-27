import { mineTriggerRadius, type MineKind } from '../simulation/mines'
import { blastRadius } from '../simulation/projectile-blast'
import { TICKS_PER_SECOND } from '../simulation/ticker'
import type { ProjectileEntity } from '../simulation/types'
import type { ProjectionContext } from './projectile-renderer'
import { drawFlightBody } from './flight-art'

const circle = Math.PI * 2

// The symbol stays legible at tactical zoom. Only the footprint scales with the map.
export function drawMine(ctx: CanvasRenderingContext2D, shot: ProjectileEntity, kind: MineKind,
  iso: ProjectionContext, armed: boolean, hostile: boolean): void {
  const timed = kind === 'timer'
  const accent = hostile ? '#ff8067' : timed ? '#ffda78' : '#8fffea'
  const ink = '#06202d'
  if (armed) {
    const radius = (timed ? blastRadius(shot.damage) : mineTriggerRadius(kind)) * iso.scale * Math.SQRT2
    const height = radius * (iso.tiltFactor ?? 1)
    ctx.beginPath()
    ctx.ellipse(0, 0, radius, height, 0, 0, circle)
    ctx.fillStyle = accent + '1a'
    ctx.fill()
    if (timed || kind === 'guided') ctx.setLineDash(timed ? [5, 3] : [2, 2])
    ctx.strokeStyle = accent + 'd9'
    ctx.lineWidth = 1.2
    ctx.stroke()
    ctx.setLineDash([])
    if (timed) {
      const label = (Math.ceil(shot.lifetime * 10 / TICKS_PER_SECOND) / 10).toFixed(1) + 's'
      const y = -Math.max(18, height + 2)
      ctx.font = 'bold 12px monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'bottom'
      ctx.strokeStyle = ink
      ctx.fillStyle = accent
      ctx.lineWidth = 3
      ctx.strokeText(label, 0, y)
      ctx.fillText(label, 0, y)
    }
    // Keep small contact footprints visible beneath the mooring.
    ctx.strokeStyle = accent
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(0, -6)
    ctx.stroke()
    ctx.translate(0, -9)
  }

  const r = armed ? 4.5 : 3.5
  if (drawFlightBody(ctx, 'mine', armed ? 18 : 14)) {
    ctx.strokeStyle = accent
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(0, 0, r + 1, 0, circle)
    ctx.stroke()
    if (hostile) {
      ctx.fillStyle = '#ffccae'
      ctx.fillRect(-1, -3, 2, 3.5)
      ctx.fillRect(-1, 1.5, 2, 1.5)
    }
    return
  }
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (let i = 0; i < 8; i++) {
    const a = circle * i / 8
    ctx.moveTo(0, 0)
    ctx.lineTo(Math.cos(a) * (r + 2), Math.sin(a) * (r + 2))
  }
  ctx.strokeStyle = ink
  ctx.lineWidth = 3.4
  ctx.stroke()
  ctx.strokeStyle = accent
  ctx.lineWidth = 1.6
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, circle)
  ctx.fillStyle = ink
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = accent
  if (hostile) {
    ctx.fillRect(-1, -3, 2, 3.5)
    ctx.fillRect(-1, 1.5, 2, 1.5)
  } else {
    ctx.beginPath()
    ctx.arc(-.6, -.7, 1.6, 0, circle)
    ctx.fill()
  }
}
