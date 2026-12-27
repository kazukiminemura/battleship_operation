import { radarRange, observerRange, visualShipRange } from '../simulation/detection'
import type { ShipEntity, WeatherCondition } from '../simulation/types'

// Recognition varies by target. Use the same reference hull on every display.
export function sensorRanges(ship: ShipEntity, weather: WeatherCondition) {
  const coverage = observerRange(ship, weather)
  const visual = Math.min(coverage, visualShipRange(ship, { templateId: 'hull.enemy.destroyer.basic' }, weather))
  return {
    visual: { metres: visual, color: '#8fdcff', dash: [5, 4] },
    radar: { metres: radarRange(ship, weather), color: '#58f5ad', dash: [] },
  }
}

export function drawSensorRings(ctx: CanvasRenderingContext2D, ranges: ReturnType<typeof sensorRanges>,
  x: number, y: number, scale: number, tilt = 1) {
  ctx.save()
  ctx.lineWidth = 1.5
  for (const ring of [ranges.radar, ranges.visual]) {
    if (!ring.metres) continue
    const radius = ring.metres * scale
    ctx.beginPath()
    ctx.ellipse(x, y, radius, radius * tilt, 0, 0, Math.PI * 2)
    ctx.strokeStyle = ring.color
    ctx.setLineDash(ring.dash)
    ctx.stroke()
  }
  ctx.restore()
}
