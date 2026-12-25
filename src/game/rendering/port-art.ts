import { fuelTank, shedHalfDepth, shedHalfWidth, tankRadius } from '../data/port'
import type { BuildingEntity } from '../simulation/types'
import { drawBlast } from './blast-art'

export function drawPortSite(ctx: CanvasRenderingContext2D, b: BuildingEntity, x: number, y: number,
  scale: number, tilt: number, tick: number) {
  const tank = b.templateId === fuelTank
  const ruined = b.destroyed
  const seed = b.pos.x * .21
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  if (tank) {
    const r = tankRadius * Math.SQRT2
    const height = ruined ? 8 : 72
    const disc = (offset: number, radius: number, color: string) => {
      ctx.beginPath()
      ctx.ellipse(0, offset, radius, radius * tilt, 0, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
    }
    disc(6, r + 3, '#202626')
    disc(0, r, '#4c4c43')
    const steel = ctx.createLinearGradient(-r, 0, r, 0)
    steel.addColorStop(0, '#777870')
    steel.addColorStop(.28, '#f1ead8')
    steel.addColorStop(.65, '#b6b6aa')
    steel.addColorStop(1, '#474d4d')
    ctx.fillStyle = ruined ? '#382e27' : steel
    ctx.beginPath()
    ctx.ellipse(0, 0, r, r * tilt, 0, 0, Math.PI)
    ctx.lineTo(-r, -height)
    ctx.lineTo(r, -height)
    ctx.fill()
    if (!ruined) {
      ctx.strokeStyle = '#a34427'
      ctx.lineWidth = 8
      ctx.beginPath()
      ctx.ellipse(0, -height + 16, r - 1, r * tilt, 0, 0, Math.PI)
      ctx.stroke()
      ctx.strokeStyle = '#424a48'
      ctx.lineWidth = 2
      for (const dx of [0, 10]) {
        ctx.beginPath()
        ctx.moveTo(dx, r * tilt)
        ctx.lineTo(dx, r * tilt - height)
        ctx.stroke()
      }
      ctx.fillStyle = '#424a48'
      for (let dy = 4; dy < height; dy += 8) ctx.fillRect(0, r * tilt - dy, 10, 2)
    }
    disc(-height, r, ruined ? '#594936' : '#454c48')
    disc(-height, r - 4, ruined ? '#1e1d1c' : '#e4dfce')
    if (!ruined) {
      disc(-height, r * .7, '#b8b6ad')
      disc(-height, r * .65, '#d0ccbe')
      disc(-height - 3, r * .17, '#636760')
    }
  } else {
    const w = shedHalfWidth, d = shedHalfDepth
    ctx.transform(1, tilt, -1, tilt, 0, 0)
    ctx.fillStyle = '#363837'
    ctx.fillRect(-w, -d, w * 2, d * 2)
    if (ruined) {
      ctx.fillStyle = '#211f1c'
      ctx.fillRect(-w + 4, -d + 4, w * 2 - 8, d * 2 - 8)
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i % 2 ? '#5e5245' : '#423a34'
        ctx.fillRect(-w + 18 * i, 23 * Math.sin(seed + i) - 20, 12, 46)
      }
    } else {
      // A vertical rise in screen space offsets both world axes equally.
      const rise = 27 / tilt
      ctx.fillStyle = '#454e55'
      ctx.beginPath()
      ctx.moveTo(-w, d); ctx.lineTo(w, d); ctx.lineTo(w - rise, d - rise); ctx.lineTo(-w - rise, d - rise)
      ctx.fill()
      ctx.fillStyle = '#908875'
      ctx.beginPath()
      ctx.moveTo(w, d); ctx.lineTo(w, -d); ctx.lineTo(w - rise, -d - rise); ctx.lineTo(w - rise, d - rise)
      ctx.fill()
      ctx.save()
      ctx.transform(1, 0, -1, -1, 0, d)
      for (const door of [-50, 0, 50]) {
        ctx.fillStyle = '#202f35'
        ctx.fillRect(door - 17, 0, 34, rise * .72)
        ctx.fillStyle = '#be9771'
        ctx.fillRect(door - 17, rise * .72, 34, 3)
      }
      ctx.restore()
      ctx.translate(-rise, -rise)
      ctx.fillStyle = '#b4c3c6'; ctx.fillRect(-w, -d, w * 2, d)
      ctx.fillStyle = '#657f8a'; ctx.fillRect(-w, 0, w * 2, d)
      ctx.fillStyle = '#45555b'
      for (let i = -3; i <= 3; i++) ctx.fillRect(i * 20, -d, 2, d * 2)
      ctx.fillStyle = '#e0dccd'
      ctx.fillRect(-w, -2, w * 2, 4)
    }
  }
  ctx.restore()
  if (ruined) {
    const phase = tick * .18 + seed
    drawBlast(ctx, x, y - 9 * scale, Math.max(6, (tank ? 146 : 78) * scale) * (1 + .1 * Math.sin(phase)),
      .28 + .08 * Math.cos(phase), b.pos.x)
  } else if (b.hp < b.maxHp) {
    const width = Math.max(6, b.radius * scale * 1.5)
    ctx.fillStyle = '#201e1b'; ctx.fillRect(x - width / 2, y - 125 * scale, width, 2)
    ctx.fillStyle = '#ffc789'; ctx.fillRect(x - width / 2, y - 125 * scale, width * b.hp / b.maxHp, 2)
  }
}
