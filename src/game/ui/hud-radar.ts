import type { BuildingEntity, ShipEntity } from '../simulation/types'
import { roundRect } from '../rendering/canvas-utils'
import { drawOperationBounds } from '../rendering/operation-bounds'
import { observerRange } from '../simulation/detection'
import { plotOrders } from './battle-orders'
import { chartLayout, type HudFrame, type ClickRegion } from './hud-layout'

const RADAR_WORLD_RANGE = 4500
const RADAR_CONTACT_TICKS = 120

const sensorDisplays = {
  sonar: { label: '音探', color: '#6abaff', background: '#041a35' },
  radar: { label: '電探', color: '#ff8585', background: '#300b12' },
  both: { label: '音探＋電探', color: '#66eb9b', background: '#03261b' },
}
export type SensorDisplay = typeof sensorDisplays[keyof typeof sensorDisplays]

export function sensorDisplay({ systems }: ShipEntity): SensorDisplay | undefined {
  const sonar = (systems?.sonar ?? 0) > 0
  const radar = (systems?.radar ?? 0) > 0
  if (sonar && radar) return sensorDisplays.both
  if (sonar) return sensorDisplays.sonar
  if (radar) return sensorDisplays.radar
}

export interface RadarContact {
  tick: number
  stage: number
  x: number
  y: number
  templateId: string
}

export function drawRadar(
  { ctx, canvas, player, state, worldSize }: HudFrame,
  display: SensorDisplay,
  radarContacts: Map<string, RadarContact>,
  map?: ClickRegion,
): void {
  const { w: rSize, x: rX, y: rY } = map ?? chartLayout(canvas, true).radar

  // background
  ctx.fillStyle = display.background
  ctx.strokeStyle = display.color
  ctx.lineWidth = 1.5
  roundRect(ctx, rX, rY, rSize, rSize, 6)
  ctx.fill(); ctx.stroke()
  ctx.save()
  roundRect(ctx, rX, rY, rSize, rSize, 6)
  ctx.clip()

  const cX = rX + rSize / 2
  const cY = rY + rSize / 2
  const radarR = rSize / 2
  const sweepAngle = (state.tick * 0.055) % (Math.PI * 2)

  const toRadar = (wx: number, wy: number): [number, number] => [
    cX + ((wx - player.pos.x) / RADAR_WORLD_RANGE) * radarR,
    cY + ((wy - player.pos.y) / RADAR_WORLD_RANGE) * radarR,
  ]
  const isInRadarRange = (wx: number, wy: number, margin = 0): boolean => {
    const dx = wx - player.pos.x
    const dy = wy - player.pos.y
    return dx * dx + dy * dy <= (RADAR_WORLD_RANGE + margin) * (RADAR_WORLD_RANGE + margin)
  }
  const sweepStrength = (sx: number, sy: number): number => {
    const angle = Math.atan2(sy - cY, sx - cX)
    const diff = angularDistance(angle, sweepAngle)
    return Math.max(0, 1 - diff / 0.42)
  }

  // land masses
  for (const land of state.mapObstacles) {
    if (!isInRadarRange(land.x, land.y, Math.max(land.rx, land.ry))) continue

    if (land.points && land.points.length >= 3) {
      // Outer glow ring (scaled 8% out from center)
      ctx.beginPath()
      land.points.forEach((p, i) => {
        const [sx, sy] = toRadar(land.x + (p.x - land.x) * 1.08, land.y + (p.y - land.y) * 1.08)
        if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy)
      })
      ctx.closePath()
      ctx.strokeStyle = 'rgba(125,211,252,0.22)'
      ctx.lineWidth = 1.5
      ctx.stroke()

      // Filled polygon
      ctx.beginPath()
      land.points.forEach((p, i) => {
        const [sx, sy] = toRadar(p.x, p.y)
        if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy)
      })
      ctx.closePath()
      ctx.fillStyle = 'rgba(132,204,22,0.20)'
      ctx.fill()
      ctx.strokeStyle = 'rgba(190,242,100,0.48)'
      ctx.lineWidth = 0.8
      ctx.stroke()
    } else {
      const [lx, ly] = toRadar(land.x, land.y)
      const rx = (land.rx / RADAR_WORLD_RANGE) * radarR
      const ry = (land.ry / RADAR_WORLD_RANGE) * radarR

      ctx.beginPath()
      ctx.ellipse(lx, ly, rx * 1.18, ry * 1.18, 0, 0, Math.PI * 2)
      ctx.strokeStyle = 'rgba(125,211,252,0.22)'
      ctx.lineWidth = 2
      ctx.stroke()

      ctx.beginPath()
      ctx.ellipse(lx, ly, rx * 1.08, ry * 1.08, 0, 0, Math.PI * 2)
      ctx.strokeStyle = 'rgba(186,230,253,0.18)'
      ctx.lineWidth = 1
      ctx.stroke()

      ctx.beginPath()
      ctx.ellipse(lx, ly, rx, ry, 0, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(132,204,22,0.20)'
      ctx.fill()
      ctx.strokeStyle = 'rgba(190,242,100,0.48)'
      ctx.lineWidth = 0.8
      ctx.stroke()
    }
  }

  const [left, top] = toRadar(0, 0)
  const [right, bottom] = toRadar(worldSize, worldSize)
  ctx.save()
  ctx.strokeStyle = '#ffbd62'
  ctx.lineWidth = 2
  ctx.setLineDash([5, 3])
  ctx.strokeRect(left, top, right - left, bottom - top)
  ctx.restore()

  // sweep rings
  ctx.strokeStyle = display.color + '42'
  ctx.lineWidth = 1
  for (const r of [0.25, 0.5, 0.75, 1]) {
    ctx.beginPath()
    ctx.arc(rX + rSize / 2, rY + rSize / 2, (rSize / 2) * r, 0, Math.PI * 2)
    ctx.stroke()
  }

  // crosshair
  ctx.strokeStyle = display.color + '33'
  ctx.beginPath()
  ctx.moveTo(rX + rSize / 2, rY)
  ctx.lineTo(rX + rSize / 2, rY + rSize)
  ctx.moveTo(rX, rY + rSize / 2)
  ctx.lineTo(rX + rSize, rY + rSize / 2)
  ctx.stroke()

  // detection range ring
  const detR = (observerRange(player, state.weather) / RADAR_WORLD_RANGE) * radarR
  ctx.beginPath()
  ctx.arc(cX, cY, detR, 0, Math.PI * 2)
  ctx.strokeStyle = display.color + '99'
  ctx.lineWidth = 1
  ctx.setLineDash([4, 3])
  ctx.stroke()
  ctx.setLineDash([])

  const liveEnemyIds = new Set<string>()
  const knownEnemyIds = new Set<string>(state.enemyContacts.keys())
  for (const entity of state.entities.values()) {
    if (entity.kind !== 'ship' && entity.kind !== 'aircraft') continue
    const ship = entity as ShipEntity
    if (ship.destroyed || ship.team === 'player') continue

    liveEnemyIds.add(ship.id)
    if (!state.detectedByPlayer.has(ship.id)) continue
    knownEnemyIds.add(ship.id)
    if (!isInRadarRange(ship.pos.x, ship.pos.y)) continue
    const [bx, by] = toRadar(ship.pos.x, ship.pos.y)
    if (sweepStrength(bx, by) > 0.72) {
      radarContacts.set(ship.id, {
        tick: state.tick,
        stage: state.stage,
        x: ship.pos.x,
        y: ship.pos.y,
        templateId: ship.templateId,
      })
    }
  }
  for (const [id, contact] of radarContacts) {
    if (contact.stage !== state.stage || !liveEnemyIds.has(id) || !knownEnemyIds.has(id) || state.tick - contact.tick > RADAR_CONTACT_TICKS || contact.tick > state.tick) {
      radarContacts.delete(id)
    }
  }

  // rotating radar sweep
  ctx.save()
  ctx.beginPath()
  ctx.rect(rX, rY, rSize, rSize)
  ctx.clip()
  ctx.globalCompositeOperation = 'screen'
  ctx.fillStyle = display.color
  const sweepSteps = 7
  for (let i = 0; i < sweepSteps; i++) {
    const width = 0.12 + i * 0.055
    const alpha = 0.18 * (1 - i / sweepSteps)
    ctx.beginPath()
    ctx.moveTo(cX, cY)
    ctx.arc(cX, cY, radarR, sweepAngle - width, sweepAngle - width * 0.18)
    ctx.closePath()
    ctx.globalAlpha = alpha
    ctx.fill()
  }
  ctx.globalAlpha = 1
  const sx = cX + Math.cos(sweepAngle) * radarR
  const sy = cY + Math.sin(sweepAngle) * radarR
  const sweepGrad = ctx.createLinearGradient(cX, cY, sx, sy)
  sweepGrad.addColorStop(0, display.color + '14')
  sweepGrad.addColorStop(0.75, display.color + '90')
  sweepGrad.addColorStop(1, display.color)
  ctx.beginPath()
  ctx.moveTo(cX, cY)
  ctx.lineTo(sx, sy)
  ctx.strokeStyle = sweepGrad
  ctx.lineWidth = 1.7
  ctx.stroke()
  ctx.restore()

  // scanned enemy afterimages
  for (const contact of radarContacts.values()) {
    const age = state.tick - contact.tick
    if (age < 0 || age > RADAR_CONTACT_TICKS) continue
    if (!isInRadarRange(contact.x, contact.y)) continue
    const fade = 1 - age / RADAR_CONTACT_TICKS
    const [bx, by] = toRadar(contact.x, contact.y)
    const isCruiser = contact.templateId === 'hull.cruiser.basic'
    const isBoss = contact.templateId === 'hull.enemy.boss.dreadnought'
    const outer = isBoss ? 8 : isCruiser ? 5.5 : 3.5
    const inner = isBoss ? 4 : isCruiser ? 3 : 2

    ctx.beginPath()
    ctx.arc(bx, by, outer, 0, Math.PI * 2)
    ctx.fillStyle = isBoss
      ? `rgba(216,70,239,${fade * 0.26})`
      : isCruiser
        ? `rgba(251,146,60,${fade * 0.24})`
        : `rgba(239,68,68,${fade * 0.22})`
    ctx.fill()

    ctx.beginPath()
    ctx.arc(bx, by, inner, 0, Math.PI * 2)
    ctx.fillStyle = isBoss
      ? `rgba(232,121,249,${fade * 0.78})`
      : isCruiser
        ? `rgba(251,146,60,${fade * 0.72})`
        : `rgba(248,113,113,${fade * 0.68})`
    ctx.fill()
  }

  // buildings / bases
  for (const entity of state.entities.values()) {
    if (entity.kind !== 'building') continue
    const building = entity as BuildingEntity
    if (building.destroyed) continue
    if (!state.detectedByPlayer.has(building.id)) continue
    if (!isInRadarRange(building.pos.x, building.pos.y, building.radius)) continue

    const [bx, by] = toRadar(building.pos.x, building.pos.y)
    const pulse = sweepStrength(bx, by)
    const size = building.templateId.includes('command') ? 5 : 4
    ctx.fillStyle = building.team === 'enemy'
      ? `rgba(250,204,21,${0.68 + pulse * 0.32})`
      : `rgba(148,163,184,${0.55 + pulse * 0.30})`
    ctx.strokeStyle = building.templateId.includes('radar') ? '#67e8f9' : 'rgba(15,23,42,0.85)'
    ctx.lineWidth = 1
    ctx.fillRect(bx - size / 2, by - size / 2, size, size)
    ctx.strokeRect(bx - size / 2 + 0.5, by - size / 2 + 0.5, size - 1, size - 1)
  }

  // enemy blips
  const radarShips = new Set<string>()
  for (const entity of state.entities.values()) {
    if (entity.kind !== 'ship' && entity.kind !== 'aircraft') continue
    const ship = entity as ShipEntity
    if (ship.destroyed) continue
    if (ship.team === 'player' || !state.detectedByPlayer.has(ship.id)) continue
    if (!isInRadarRange(ship.pos.x, ship.pos.y)) continue

    const [bx, by] = toRadar(ship.pos.x, ship.pos.y)
    const isCruiser = ship.templateId === 'hull.cruiser.basic'
    const isBoss = ship.templateId === 'hull.enemy.boss.dreadnought'
    const pulse = sweepStrength(bx, by)
    const contact = radarContacts.get(ship.id)
    const contactFade = contact && contact.stage === state.stage
      ? Math.max(0, 1 - (state.tick - contact.tick) / RADAR_CONTACT_TICKS)
      : 0
    const signal = Math.max(pulse, contactFade * 0.55)

    // スイープ前（未探知）は描画しない
    if (signal <= 0) continue
    if (entity.kind === 'ship') radarShips.add(ship.id)

    // pulsing outer ring
    ctx.beginPath()
    ctx.arc(bx, by, isBoss ? 7 + signal * 2 : isCruiser ? 5 + signal * 1.5 : 3 + signal, 0, Math.PI * 2)
    ctx.fillStyle = isBoss
      ? `rgba(216,70,239,${signal * 0.56})`
      : isCruiser
        ? `rgba(251,146,60,${signal * 0.52})`
        : `rgba(239,68,68,${signal * 0.48})`
    ctx.fill()

    ctx.beginPath()
    ctx.arc(bx, by, isBoss ? 4 : isCruiser ? 3 : 2, 0, Math.PI * 2)
    ctx.fillStyle = isBoss
      ? `rgba(232,121,249,${signal * 0.78})`
      : isCruiser
        ? `rgba(251,146,60,${signal * 0.72})`
        : `rgba(248,113,113,${signal * 0.70})`
    ctx.fill()
  }

  // player blip
  drawOperationBounds(ctx, state, toRadar, 'radar', radarShips)
  plotOrders(ctx, state, toRadar)
  const [px, py] = toRadar(player.pos.x, player.pos.y)
  ctx.beginPath()
  ctx.arc(px, py, 3, 0, Math.PI * 2)
  ctx.fillStyle = '#60a5fa'
  ctx.fill()
  ctx.restore()

  // label
  ctx.fillStyle = display.color
  ctx.font = map ? 'bold 11px sans-serif' : 'bold 13px sans-serif'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(display.label, rX + 5, rY + 14)
  ctx.font = rSize < 90 ? 'bold 10px sans-serif' : 'bold 11px sans-serif'
  ctx.fillText(`${(RADAR_WORLD_RANGE / 1000).toFixed(1)}km`, rX + 4, rY + rSize - 5)
  ctx.textAlign = 'right'
  ctx.fillText(map ? '全図へ ›' : 'RADAR', rX + rSize - 4, rY + rSize - 5)
  ctx.textAlign = 'left'
}

function angularDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % (Math.PI * 2)
  return Math.min(diff, Math.PI * 2 - diff)
}
