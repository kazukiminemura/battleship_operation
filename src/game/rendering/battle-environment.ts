import type { battleViewport } from './battle-viewport'
import { WORLD_SIZE } from '../simulation/movement'
import { type BattleLayer, signedNoise } from './battle-layer'
import type { WeatherMode } from './visible-scene'

export function renderSeaBoundary(view: BattleLayer): void {
  const { ctx } = view
  const { canvas } = ctx
  ctx.save()
  if (view.chase) {
    // Show the border as a nearby navigation warning, not a stripe across
    // the distant horizon. This clip also keeps the sky clear outside the chart.
    const y = view.chase.seaRowAtDepth(6000)
    ctx.beginPath()
    ctx.rect(0, y, canvas.width, canvas.height - y)
    ctx.clip()
  }
  const area = new Path2D()
  const corners = [{ x: 0, y: 0 }, { x: WORLD_SIZE, y: 0 }, { x: WORLD_SIZE, y: WORLD_SIZE }, { x: 0, y: WORLD_SIZE }]
  const points = view.chase?.seaPolygon(corners) ?? corners.map(p => view.project(p.x, p.y))
  for (const point of points) area.lineTo(...point)
  area.closePath()
  const outside = new Path2D(area)
  outside.rect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = 'rgba(4, 11, 24, .68)'
  ctx.fill(outside, 'evenodd')
  ctx.strokeStyle = '#241908'
  ctx.lineWidth = 5
  ctx.stroke(area)
  ctx.setLineDash([14, 8])
  ctx.strokeStyle = '#ffbd62'
  ctx.lineWidth = 3
  ctx.stroke(area)
  ctx.restore()
}

export function renderGrid(view: BattleLayer, zoomLevel: number): void {
  const { ctx } = view
  ctx.strokeStyle = 'rgba(120,210,255,0.11)'
  ctx.lineWidth = 0.45
  const step = zoomLevel < .125 ? 10000 : zoomLevel < 1 ? 2000 : 500
  for (let i = 0; i <= WORLD_SIZE; i += step) {
    const [ax, ay] = view.project(i, 0)
    const [bx, by] = view.project(i, WORLD_SIZE)
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke()
    const [cx, cy] = view.project(0, i)
    const [dx, dy] = view.project(WORLD_SIZE, i)
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(dx, dy); ctx.stroke()
  }
}

export function renderTacticalAtmosphere(view: BattleLayer, viewport: ReturnType<typeof battleViewport>, camX: number, camY: number, weather: WeatherMode): void {
  const { ctx } = view
  const { canvas } = ctx
  const cx = canvas.width / 2
  const cy = viewport.top + (canvas.height - viewport.top - viewport.bottom) / 2
  const radius = Math.max(canvas.width, canvas.height) * 0.72

  ctx.save()
  ctx.globalCompositeOperation = 'multiply'
  const storm = ctx.createLinearGradient(0, viewport.top, 0, canvas.height - viewport.bottom)
  if (weather === 'storm') {
    storm.addColorStop(0, 'rgba(30,36,42,0.44)')
    storm.addColorStop(0.42, 'rgba(20,28,35,0.28)')
    storm.addColorStop(1, 'rgba(2,8,14,0.36)')
  } else {
    storm.addColorStop(0, 'rgba(255,255,255,0.03)')
    storm.addColorStop(0.46, 'rgba(31,62,82,0.08)')
    storm.addColorStop(1, 'rgba(5,34,56,0.13)')
  }
  ctx.fillStyle = storm
  ctx.fillRect(0, viewport.top, canvas.width, canvas.height - viewport.top - viewport.bottom)
  ctx.restore()

  ctx.save()
  ctx.globalCompositeOperation = 'multiply'
  const vignette = ctx.createRadialGradient(cx, cy, radius * 0.18, cx, cy, radius)
  vignette.addColorStop(0, 'rgba(255,255,255,0)')
  vignette.addColorStop(0.62, weather === 'storm' ? 'rgba(48,55,61,0.16)' : 'rgba(29,70,90,0.07)')
  vignette.addColorStop(1, weather === 'storm' ? 'rgba(0,0,0,0.68)' : 'rgba(0,15,26,0.36)')
  ctx.fillStyle = vignette
  ctx.fillRect(0, viewport.top, canvas.width, canvas.height - viewport.top - viewport.bottom)
  ctx.restore()

  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  ctx.globalAlpha = weather === 'storm' ? 0.10 : 0.045
  ctx.drawImage(canvas, -1, viewport.top, canvas.width, canvas.height - viewport.top - viewport.bottom, 0, viewport.top, canvas.width, canvas.height - viewport.top - viewport.bottom)
  ctx.globalAlpha = weather === 'storm' ? 0.08 : 0.035
  ctx.drawImage(canvas, 1, viewport.top, canvas.width, canvas.height - viewport.top - viewport.bottom, 0, viewport.top, canvas.width, canvas.height - viewport.top - viewport.bottom)
  ctx.restore()

  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  ctx.fillStyle = weather === 'storm' ? 'rgba(190,225,235,0.035)' : 'rgba(255,255,255,0.020)'
  for (let y = viewport.top; y < canvas.height - viewport.bottom; y += 3) {
    ctx.fillRect(0, y, canvas.width, 1)
  }
  ctx.restore()

  ctx.save()
  ctx.globalCompositeOperation = 'overlay'
  const count = Math.round((canvas.width * (canvas.height - viewport.top - viewport.bottom)) / (weather === 'storm' ? 7000 : 11500))
  for (let i = 0; i < count; i++) {
    const x = (signedNoise(camX * 0.021, camY * 0.019, i + 2500) * 0.5 + 0.5) * canvas.width
    const y = viewport.top + (signedNoise(camY * 0.023, camX * 0.017, i + 2600) * 0.5 + 0.5) * (canvas.height - viewport.top - viewport.bottom)
    const alpha = (weather === 'storm' ? 0.04 : 0.025) + Math.abs(signedNoise(x, y, i + 2700)) * (weather === 'storm' ? 0.10 : 0.055)
    ctx.fillStyle = i % 2 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`
    ctx.fillRect(x, y, 1, 1)
  }
  ctx.restore()
}
