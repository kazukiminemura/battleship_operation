import { galleryGuns } from '../data/yamato-aa'
import type { GalleryMount } from '../simulation/gallery-defense'
import { TICKS_PER_SECOND } from '../simulation/ticker'

type Battery = Pick<GalleryMount, 'type' | 'ready' | 'spent'>

export function galleryStatus(mounts: readonly Battery[], tick: number) {
  const totals = {
    twin: { name: '12.7cm高角砲', ammo: 0, total: 0, ready: 0, next: Infinity },
    triple: { name: '25mm機銃', ammo: 0, total: 0, ready: 0, next: Infinity },
  }
  for (const mount of mounts) {
    const row = totals[mount.type]
    const remaining = Math.max(0, galleryGuns[mount.type].reserve - mount.spent)
    row.total++
    row.ammo += remaining
    if (!remaining) continue
    if (mount.ready <= tick) row.ready++
    else row.next = Math.min(row.next, mount.ready - tick)
  }
  return Object.values(totals).filter(row => row.total > 0)
}

export function drawGalleryStatus(ctx: CanvasRenderingContext2D, mounts: readonly Battery[], tick: number,
  x: number, y: number, width: number, height: number) {
  const rows = galleryStatus(mounts, tick)
  const stacked = width < 560
  const heading = stacked ? 58 : 76
  const cell = (width - heading) / (stacked ? 1 : rows.length)
  const line = stacked ? height / rows.length : height
  ctx.save()
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#0b222d'
  ctx.fillRect(x, y, width, height)
  ctx.fillStyle = '#16404a'
  ctx.fillRect(x, y, heading, height)
  ctx.font = 'bold 13px sans-serif'
  ctx.fillStyle = '#93f3e5'
  ctx.fillText('自動対空', x + heading / 2, y + height / 2, heading - 6)
  ctx.font = 'bold 12px sans-serif'
  for (const [i, row] of rows.entries()) {
    const left = x + heading + (stacked ? 0 : i * cell)
    const cy = y + line * (stacked ? i + .5 : .5)
    const loading = Number.isFinite(row.next)
    const seconds = (Math.ceil(row.next * 10 / TICKS_PER_SECOND) / 10).toFixed(1)
    const status = !row.ammo ? '弾切れ' : `装填済 ${row.ready}/${row.total}基` + (loading ? `　次まで ${seconds}秒` : '')
    ctx.fillStyle = '#42667c'
    ctx.fillRect(left, cy - line / 2 + 3, 1, line - 6)
    ctx.fillStyle = '#e4f1fb'
    ctx.textAlign = 'left'
    ctx.fillText(`${row.name}　残弾 ${row.ammo}`, left + 8, cy, cell * .48 - 10)
    ctx.fillStyle = !row.ammo ? '#ff9182' : loading ? '#ffd27b' : '#85e3b8'
    ctx.textAlign = 'right'
    ctx.fillText(status, left + cell - 8, cy, cell * .52 - 10)
  }
  ctx.restore()
}
