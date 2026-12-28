import type { RushState } from '../simulation/types'
import { CHAIN_TICKS, RUSH_TICKS } from '../simulation/rush'
import { TICKS_PER_SECOND } from '../simulation/ticker'
import salvoIcon from './skills/salvo.svg'

const salvo = typeof Image === 'undefined' ? undefined : new Image()
if (salvo) salvo.src = salvoIcon

const rushPanel = { x: 12, y: 148, w: 240, h: 60 }
export const skillPanel = { x: rushPanel.x, y: rushPanel.y + rushPanel.h + 6, w: rushPanel.w, h: 78 }
export const ordersTop = skillPanel.y + skillPanel.h + 6

export function drawRush(ctx: CanvasRenderingContext2D, rush: RushState, tick: number) {
  const region = { id: 'command:rush', ...rushPanel }
  const { x, y, w, h } = region
  const left = rush.until - tick
  const active = left > 0
  const ready = rush.charge === 100
  const accent = active ? '#ffb34b' : ready ? '#72ffda' : '#91bad1'
  const status = active ? (left / TICKS_PER_SECOND).toFixed(1) + ' 秒'
    : rush.armed ? '取消' : ready ? '発動' : rush.charge + '%'
  ctx.save()
  ctx.translate(x, y)
  ctx.fillStyle = active ? 'rgba(55,26,9,.91)' : 'rgba(2,18,29,.9)'
  ctx.fillRect(0, 0, w, h)
  ctx.strokeStyle = accent
  ctx.lineWidth = 1
  ctx.strokeRect(.5, .5, w - 1, h - 1)
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillStyle = accent
  ctx.fillRect(8, 7, 22, 21)
  ctx.font = 'bold 16px monospace'
  ctx.fillStyle = '#081822'
  ctx.fillText('F', 14, 18)
  ctx.fillStyle = '#fff'
  ctx.font = 'bold 15px sans-serif'
  if (salvo?.naturalWidth) ctx.drawImage(salvo, 36, 6, 24, 24)
  ctx.fillText(active ? '装填速度 ×3' : rush.armed ? '目標捕捉待ち' : '一斉射撃', 66, 18)
  ctx.fillStyle = accent
  ctx.textAlign = 'right'
  ctx.fillText(status, w - 9, 18)
  ctx.fillStyle = '#354954'
  ctx.fillRect(8, 33, w - 16, 4)
  ctx.fillStyle = accent
  ctx.fillRect(8, 33, (w - 16) * (active ? Math.min(1, left / RUSH_TICKS) : rush.charge / 100), 4)
  ctx.font = 'bold 14px monospace'
  ctx.fillText(rush.score.toLocaleString('ja-JP'), w - 9, 49)
  ctx.textAlign = 'left'
  ctx.fillStyle = '#b6cddd'
  ctx.fillText('SCORE', 8, 49)
  if (rush.chain > 0) {
    ctx.translate(0, ordersTop - y - h - 3)
    ctx.fillStyle = 'rgba(6,18,26,.83)'
    ctx.fillRect(0, h + 3, w, 34)
    ctx.fillStyle = '#ffda75'
    ctx.font = 'italic bold 23px monospace'
    ctx.fillText(String(rush.chain), 9, h + 19)
    ctx.font = 'bold 14px sans-serif'
    ctx.fillText('連続撃破', 54, h + 20)
    ctx.textAlign = 'right'
    ctx.fillText('撃破点 ×' + Math.min(10, rush.chain), w - 9, h + 20)
    ctx.fillRect(0, h + 35, w * Math.max(0, rush.chainUntil - tick) / CHAIN_TICKS, 2)
  }
  ctx.restore()
  return region
}
