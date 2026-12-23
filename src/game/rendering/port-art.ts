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
    const height = ruined ? 6 : 36
    const disc = (offset: number, radius: number, color: string) => {
      ctx.beginPath()
      ctx.ellipse(0, offset, radius, radius * tilt, 0, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
    }
    disc(6, r + 3, '#202626')
    disc(0, r, '#4c4c43')
    ctx.fillStyle = ruined ? '#382e27' : '#7c7969'
    ctx.fillRect(-r, -height, r * 2, height)
    if (!ruined) {
      ctx.fillStyle = '#b7b4a3'
      ctx.fillRect(-r * .72, -height, r * .45, height + 10)
    }
    disc(-height, r, ruined ? '#594936' : '#5a5b53')
    disc(-height, r - 4, ruined ? '#1e1d1c' : '#c7c4b4')
    if (!ruined) disc(-height, r * .2, '#8b897c')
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
      ctx.translate(-14, -14)
      ctx.fillStyle = '#a7afad'; ctx.fillRect(-w, -d, w * 2, d)
      ctx.fillStyle = '#697679'; ctx.fillRect(-w, 0, w * 2, d)
      ctx.fillStyle = '#434d50'
      for (let i = 0; i < 5; i++) ctx.fillRect(-w + i * 23, -d, 3, d * 2)
    }
  }
  ctx.restore()
  if (ruined) {
    const phase = tick * .18 + seed
    drawBlast(ctx, x, y - 9 * scale, Math.max(6, (tank ? 86 : 54) * scale) * (1 + .1 * Math.sin(phase)),
      .28 + .08 * Math.cos(phase), b.pos.x)
  } else if (b.hp < b.maxHp) {
    const width = Math.max(6, b.radius * scale * 1.5)
    ctx.fillStyle = '#201e1b'; ctx.fillRect(x - width / 2, y - 85 * scale, width, 2)
    ctx.fillStyle = '#ffc789'; ctx.fillRect(x - width / 2, y - 85 * scale, width * b.hp / b.maxHp, 2)
  }
}
