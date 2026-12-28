import { mineTriggerRadius, type MineKind } from '../simulation/mines'
import { blastRadius } from '../simulation/projectile-blast'
import { TICKS_PER_SECOND } from '../simulation/ticker'
import type { ProjectileEntity } from '../simulation/types'
import type { ProjectionContext } from './projectile-renderer'

const circle = Math.PI * 2

// The footprint uses world distances while the casing stays legible at tactical zoom.
export function drawMine(ctx: CanvasRenderingContext2D, shot: ProjectileEntity, kind: MineKind,
  iso: ProjectionContext, armed: boolean, hostile: boolean): void {
  const accent = hostile ? '#ff8067' : kind === 'timer' ? '#ffda78' : '#8fffea'
  if (armed) drawFootprint(ctx, shot, kind, iso, accent)

  const age = shot.initialLifetime - shot.lifetime
  const bob = Math.sin(age * .105 + shot.pos.x * .07 + shot.pos.y * .03)
  const r = Math.min(14, 6 + iso.scale * 12) * (armed ? 1 : .8)
  ctx.scale(r, r)
  ctx.fillStyle = '#00132095'
  ctx.beginPath()
  ctx.ellipse(.2, .12, 1.5, .46, 0, 0, circle)
  ctx.fill()
  ctx.lineWidth = .075
  ctx.strokeStyle = '#b9e9ed88'
  ctx.beginPath()
  ctx.ellipse(0, 0, 1.7 + bob * .15, .53, 0, 3.3, 6.1)
  ctx.stroke()
  ctx.save()
  ctx.translate(0, -.55 + bob * .09)
  ctx.rotate(bob * .06)
  const body = mineBody()
  if (body) ctx.drawImage(body, -1.5, -1.5, 3, 3)
  else paintBody(ctx)
  ctx.fillStyle = accent
  ctx.beginPath()
  ctx.arc(0, -.88, .13, 0, circle)
  ctx.fill()
  if (hostile) {
    ctx.fillRect(-.09, -.55, .18, .46)
    ctx.fillRect(-.09, .02, .18, .18)
  } else if (kind === 'guided') {
    ctx.strokeStyle = accent
    ctx.beginPath()
    ctx.arc(0, -.16, .3, 0, circle)
    ctx.stroke()
  }
  ctx.restore()
  ctx.beginPath()
  ctx.ellipse(0, 0, 1.32, .37, 0, .15, 2.98)
  ctx.strokeStyle = '#dcffffcc'
  ctx.stroke()
}

function drawFootprint(ctx: CanvasRenderingContext2D, shot: ProjectileEntity, kind: MineKind,
  iso: ProjectionContext, accent: string) {
  const timed = kind === 'timer'
  const radius = (timed ? blastRadius(shot.damage) : mineTriggerRadius(kind)) * iso.scale * Math.SQRT2
  const height = radius * (iso.tiltFactor ?? 1)
  ctx.beginPath()
  ctx.ellipse(0, 0, radius, height, 0, 0, circle)
  ctx.fillStyle = accent + '0c'
  ctx.fill()
  const dashed = timed || kind === 'guided'
  if (dashed) ctx.setLineDash(timed ? [5, 3] : [2, 2])
  ctx.strokeStyle = accent + 'a6'
  ctx.lineWidth = 1.2
  ctx.stroke()
  if (dashed) ctx.setLineDash([])
  if (timed) {
    const label = (Math.ceil(shot.lifetime * 10 / TICKS_PER_SECOND) / 10).toFixed(1) + 's'
    const y = -Math.max(30, height + 2)
    ctx.font = 'bold 12px monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    ctx.strokeStyle = '#06202d'
    ctx.fillStyle = accent
    ctx.lineWidth = 3
    ctx.strokeText(label, 0, y)
    ctx.fillText(label, 0, y)
  }
}

type PaintContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
let casing: OffscreenCanvas | null | undefined

function mineBody() {
  if (casing === undefined && typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(96, 96)
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      casing = null
      return
    }
    ctx.translate(48, 48)
    ctx.scale(32, 32)
    paintBody(ctx)
    casing = canvas
  }
  return casing
}

function paintBody(ctx: PaintContext) {
  const steel = ctx.createRadialGradient(-.4, -.58, 0, -.18, -.25, 1.27)
  steel.addColorStop(0, '#cedad9')
  steel.addColorStop(.2, '#637787')
  steel.addColorStop(.54, '#253342')
  steel.addColorStop(.8, '#060d15')
  steel.addColorStop(1, '#405663')
  ctx.lineWidth = .08
  ctx.strokeStyle = '#07101b'
  ctx.fillStyle = steel
  ctx.beginPath()
  ctx.arc(0, 0, 1, 0, circle)
  ctx.fill()
  ctx.stroke()
  for (const angle of [-1.7, -1, -.5, .5, 1, 1.7]) {
    ctx.save()
    ctx.rotate(angle)
    ctx.fillStyle = '#111a23'
    ctx.fillRect(-.15, -1.33, .3, .54)
    ctx.fillStyle = '#b58a52'
    ctx.fillRect(-.085, -1.4, .17, .44)
    ctx.fillStyle = '#ffe4ab'
    ctx.fillRect(-.1, -1.4, .08, .35)
    ctx.restore()
  }
  ctx.fillStyle = '#0d1923'
  ctx.fillRect(-.26, -1.06, .52, .37)
  ctx.beginPath()
  ctx.ellipse(0, -.12, 1, .34, 0, 0, Math.PI)
  ctx.lineWidth = .19
  ctx.stroke()
  ctx.strokeStyle = '#82969e'
  ctx.lineWidth = .055
  ctx.stroke()
  ctx.fillStyle = '#d6c7a8'
  for (const x of [-.8, -.42, 0, .42, .8]) ctx.fillRect(x - .05, .17 - x * x * .2, .1, .1)
}
