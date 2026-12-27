import { battleViewport } from '../rendering/battle-viewport'
import { roundRect } from '../rendering/canvas-utils'
import { drawSensorRings, sensorRanges } from '../rendering/sensor-ranges'
import { drawOperationBounds } from '../rendering/operation-bounds'
import { commandLayout } from './command-layout'
import { directionLabel, type Project } from './enemy-navigation'
import { chartLayout, type HudFrame, type ClickRegion } from './hud-layout'

export function drawGlobalMap(
  { ctx, canvas, player, state, worldSize }: HudFrame,
  hasSensors: boolean,
  gunRange: number,
  unproject?: Project,
  map?: ClickRegion,
): void {
  const { w: mSize, x: mX, y: mY } = map ?? chartLayout(canvas, hasSensors).chart

  ctx.fillStyle = '#020812'
  ctx.strokeStyle = '#ffbd62'
  ctx.lineWidth = 1.5
  roundRect(ctx, mX, mY, mSize, mSize, 6)
  ctx.fill(); ctx.stroke()

  ctx.save()
  roundRect(ctx, mX, mY, mSize, mSize, 6)
  ctx.clip()

  const scale = mSize / worldSize
  const toMap = (wx: number, wy: number): [number, number] => [
    mX + wx * scale,
    mY + wy * scale,
  ]

  // grid lines
  ctx.strokeStyle = 'rgba(0,200,80,0.07)'
  ctx.lineWidth = 0.5
  const gridStep = worldSize / 4
  for (let i = 1; i < 4; i++) {
    const gx = mX + i * gridStep * scale
    const gy = mY + i * gridStep * scale
    ctx.beginPath(); ctx.moveTo(gx, mY); ctx.lineTo(gx, mY + mSize); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(mX, gy); ctx.lineTo(mX + mSize, gy); ctx.stroke()
  }

  // islands
  for (const land of state.mapObstacles) {
    if (land.points && land.points.length >= 3) {
      ctx.beginPath()
      land.points.forEach((p, i) => {
        const [lx, ly] = toMap(p.x, p.y)
        if (i === 0) ctx.moveTo(lx, ly); else ctx.lineTo(lx, ly)
      })
      ctx.closePath()
      ctx.fillStyle = 'rgba(132,204,22,0.35)'
      ctx.fill()
      ctx.strokeStyle = 'rgba(190,242,100,0.55)'
      ctx.lineWidth = 0.8
      ctx.stroke()
    } else {
      const [lx, ly] = toMap(land.x, land.y)
      const rx = land.rx * scale
      const ry = land.ry * scale
      ctx.beginPath()
      ctx.ellipse(lx, ly, Math.max(rx, 1.5), Math.max(ry, 1.5), 0, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(132,204,22,0.35)'
      ctx.fill()
      ctx.strokeStyle = 'rgba(190,242,100,0.55)'
      ctx.lineWidth = 0.8
      ctx.stroke()
    }
  }

  if (unproject) {
    const { width, height } = canvas
    const viewport = battleViewport(width, height)
    const top = viewport.compact ? viewport.top : 138
    const bottom = height - (viewport.compact ? viewport.bottom : commandLayout(width).height)
    const projectCorner = (x: number, y: number) => toMap(...unproject(x * canvas.scale, y * canvas.scale))
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(...projectCorner(0, top))
    ctx.lineTo(...projectCorner(width, top))
    ctx.lineTo(...projectCorner(width, bottom))
    ctx.lineTo(...projectCorner(0, bottom))
    ctx.closePath()
    ctx.fillStyle = 'rgba(165,225,255,.16)'
    ctx.fill()
    ctx.strokeStyle = '#021727'
    ctx.lineWidth = 3.5
    ctx.stroke()
    ctx.strokeStyle = '#f1fbff'
    ctx.lineWidth = 1.5
    ctx.stroke()
    // Close the footprint along the chart edges when the camera looks beyond the sea.
    ctx.clip()
    ctx.strokeRect(mX + 1, mY + 1, mSize - 2, mSize - 2)
    ctx.restore()
  }

  const [px, py] = toMap(player.pos.x, player.pos.y)
  const ranges = sensorRanges(player, state.weather)
  drawSensorRings(ctx, ranges, px, py, scale)
  // The nearby sensor panel keeps its own scale. Distant surface contacts
  // belong on the full chart, with the same detection rule as the battle view.
  if (gunRange > 0) {
    ctx.save()
    ctx.beginPath()
    ctx.arc(px, py, gunRange * scale, 0, Math.PI * 2)
    ctx.strokeStyle = '#ffcf67'
    ctx.lineWidth = 1.25
    ctx.setLineDash([4, 3])
    ctx.stroke()
    ctx.restore()
  }
  for (const entity of state.entities.values()) {
    if (entity.kind !== 'ship' || entity.destroyed || entity.id === player.id) continue
    const friendly = entity.team === 'player'
    if (!friendly && !state.detectedByPlayer.has(entity.id)) continue
    const [x, y] = toMap(entity.pos.x, entity.pos.y)
    ctx.fillStyle = friendly ? '#85beff' : '#ff856f'
    ctx.fillRect(x - 2, y - 2, 4, 4)
  }
  drawOperationBounds(ctx, state, toMap, 'map')
  ctx.beginPath()
  ctx.arc(px, py, 3.5, 0, Math.PI * 2)
  ctx.fillStyle = '#60a5fa'
  ctx.fill()

  // heading tick
  const tickLen = 7
  ctx.beginPath()
  ctx.moveTo(px, py)
  ctx.lineTo(px + Math.cos(player.angle) * tickLen, py + Math.sin(player.angle) * tickLen)
  ctx.strokeStyle = '#93c5fd'
  ctx.lineWidth = 1.5
  ctx.stroke()

  ctx.restore()

  if (!map) {
    ctx.save()
    ctx.fillStyle = 'rgba(2,14,27,.92)'
    ctx.fillRect(mX, mY - 40, mSize, 37)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.font = 'bold 12px sans-serif'
    const line = (ring: typeof ranges.visual, y: number, name: string, distance: string) => {
      ctx.strokeStyle = ctx.fillStyle = ring.color
      ctx.setLineDash(ring.dash)
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(mX + 6, y)
      ctx.lineTo(mX + 22, y)
      ctx.stroke()
      ctx.textAlign = 'left'
      ctx.fillText(name, mX + 27, y)
      ctx.textAlign = 'right'
      ctx.fillText(distance, mX + mSize - 6, y)
    }
    line(ranges.visual, mY - 30, '目視・駆逐艦', (ranges.visual.metres / 1000).toFixed(1) + 'km')
    line(ranges.radar, mY - 13, 'レーダー最大', ranges.radar.metres
      ? (ranges.radar.metres / 1000).toFixed(1) + 'km' : player.systems?.radar ? '妨害中' : '未装備')
    ctx.restore()
  }

  ctx.fillStyle = 'rgba(0,200,80,0.6)'
  ctx.font = map ? 'bold 11px sans-serif' : '9px monospace'
  ctx.textAlign = 'right'
  ctx.fillText(map && hasSensors ? '索敵へ ›' : 'MAP', mX + mSize - 4, mY + 12)
  ctx.textAlign = 'left'
  if (gunRange && !map) {
    ctx.fillStyle = '#ffcf67'
    ctx.font = 'bold 11px sans-serif'
    ctx.fillText('主砲 ' + (gunRange / 1000).toFixed(1) + 'km', mX + 4, mY + 12)
  }
  const next = state.extraction?.target ?? state.entryPath?.[0]
  if (next && state.missionResult === 'none') {
    const distance = Math.hypot(next.x - player.pos.x, next.y - player.pos.y)
    ctx.fillStyle = '#041628'
    ctx.fillRect(mX + 2, mY + mSize - 16, mSize - 4, 14)
    ctx.fillStyle = '#98e1ff'
    ctx.font = 'bold 11px sans-serif'
    ctx.fillText((state.extraction ? '離脱 ' : '次点 ') + directionLabel(player, { pos: { ...next, z: 0 }, distance }, toMap),
      mX + 5, mY + mSize - 5, mSize - 10)
  }
}
