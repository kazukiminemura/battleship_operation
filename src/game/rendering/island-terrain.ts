import type { MapObstacle } from '../simulation/types'
import { islandCoast, type createIslandSurface } from './island-surface'

export { createIslandSurface, islandCoast } from './island-surface'

type Surface = ReturnType<typeof createIslandSurface>
type Tile = Omit<Surface, 'pixels'> & { canvas: HTMLCanvasElement }

export class IslandTerrainRenderer {
  // Coastline arrays are shared across sorties. A reused island id alone
  // doesn't identify its shape or its world position.
  private readonly tiles = new WeakMap<object, Tile | null>()
  private readonly pending = new Map<number, object>()
  private sequence = 0
  private worker?: Worker
  private failed = false

  private request(key: object, obstacle: MapObstacle): void {
    if (this.failed || this.tiles.has(key)) return
    try {
      if (!this.worker) {
        this.worker = new Worker(new URL('./island-worker.ts', import.meta.url), { type: 'module' })
        this.worker.onmessage = ({ data }: MessageEvent<{ id: number; surface: Surface }>) => {
          const target = this.pending.get(data.id)
          if (!target) return
          this.pending.delete(data.id)
          const { pixels, ...bounds } = data.surface
          const canvas = document.createElement('canvas')
          canvas.width = canvas.height = bounds.size
          const context = canvas.getContext('2d')
          if (!context) return
          context.putImageData(new ImageData(pixels, bounds.size), 0, 0)
          this.tiles.set(target, { ...bounds, canvas })
        }
        this.worker.onerror = this.worker.onmessageerror = () => this.disableWorker()
      }
      const id = ++this.sequence
      this.tiles.set(key, null)
      this.pending.set(id, key)
      this.worker.postMessage({ id, obstacle })
    } catch {
      this.disableWorker()
    }
  }

  private disableWorker(): void {
    this.failed = true
    this.worker?.terminate()
    this.pending.clear()
    console.warn('Terrain worker unavailable. Using coastline fills.')
  }

  render(ctx: CanvasRenderingContext2D, obstacle: MapObstacle, w2s: (x: number, y: number) => [number, number], tick: number): void {
    const coast = islandCoast(obstacle).map(p => w2s(p.x, p.y))
    const xs = coast.map(p => p[0]), ys = coast.map(p => p[1])
    const margin = Math.min(Math.max(...xs), Math.max(...ys),
      ctx.canvas.width - Math.min(...xs), ctx.canvas.height - Math.min(...ys))
    // Start baking shortly before the island enters the viewport.
    if (margin < -256) return
    const key = obstacle.points && obstacle.points.length >= 3 ? obstacle.points : obstacle
    this.request(key, obstacle)
    if (margin < -30) return
    const cached = this.tiles.get(key)
    ctx.save()
    ctx.beginPath()
    coast.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))
    ctx.closePath()
    // Submerged shelf and wet coastal margin, not an extruded slab.
    const [cx, cy] = w2s(obstacle.x, obstacle.y)
    const [ex, ey] = w2s(obstacle.x + 1, obstacle.y)
    const scale = Math.hypot(ex - cx, ey - cy)
    ctx.lineJoin = 'round'
    ctx.strokeStyle = 'rgba(60,159,163,0.16)'
    ctx.lineWidth = Math.max(6, scale * 60)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(80,161,153,0.31)'
    ctx.lineWidth = Math.max(3, scale * 30)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(152,177,151,0.22)'
    ctx.lineWidth = Math.max(1, scale * 10)
    ctx.stroke()
    if (cached) {
      const { minX, minY, spanX, spanY, size } = cached
      const [ox, oy] = w2s(minX, minY)
      const [xx, xy] = w2s(minX + spanX, minY)
      const [yx, yy] = w2s(minX, minY + spanY)
      ctx.save()
      ctx.transform((xx - ox) / size, (xy - oy) / size, (yx - ox) / size, (yy - oy) / size, ox, oy)
      ctx.drawImage(cached.canvas, 0, 0)
      ctx.restore()
    } else {
      ctx.fillStyle = '#39482c'
      ctx.fill()
    }
    if (obstacle.port) {
      ctx.save()
      ctx.clip()
      const [fx, fy] = w2s(obstacle.x, obstacle.y + 1)
      ctx.transform(ex - cx, ey - cy, fx - cx, fy - cy, cx, cy)
      drawNavalStation(ctx, scale)
      ctx.restore()
    }
    // Broken shore foam avoids a uniform white outline around the island.
    ctx.lineWidth = Math.max(0.65, scale * 4.5)
    for (let i = 0; i < coast.length; i++) {
      const a = coast[i]!, b = coast[(i + 1) % coast.length]!
      const pulse = 0.5 + 0.5 * Math.sin(tick * 0.035 + i * 1.7)
      ctx.strokeStyle = `rgba(218,232,217,${0.16 + pulse * 0.48})`
      ctx.beginPath()
      ctx.moveTo(a[0] + (b[0] - a[0]) * 0.12, a[1] + (b[1] - a[1]) * 0.12)
      ctx.lineTo(a[0] + (b[0] - a[0]) * 0.65, a[1] + (b[1] - a[1]) * 0.65)
      ctx.stroke()
    }
    ctx.restore()
  }
}

// Local coordinates follow the same south-facing quay as the collision polygon.
function drawNavalStation(ctx: CanvasRenderingContext2D, scale: number) {
  ctx.fillStyle = '#626963'
  ctx.fillRect(-820, -190, 1640, 890)
  ctx.fillRect(-600, -286, 1200, 130)
  ctx.fillStyle = '#3b4443'
  ctx.fillRect(-820, 14, 1640, 57)
  ctx.fillRect(-25, -286, 50, 300)
  ctx.fillStyle = '#c4b896'
  for (let x = -790; x < 800; x += 58) ctx.fillRect(x, 41, 27, 3)
  for (const x of [-625, 0, 625]) {
    const end = x === 0 ? 500 : 610
    ctx.fillStyle = '#909187'
    ctx.fillRect(x - 55, 76, 110, end - 76)
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#454744'
      ctx.fillRect(x + side * 31, 84, 4, end - 95)
      for (let y = 195; y < end; y += 54) ctx.fillRect(x + side * 48 - 5, y, 10, 18)
    }
    ctx.fillStyle = '#d5bc73'
    ctx.fillRect(x - 50, end - 15, 100, 8)
    if (scale < .09) continue
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = ['#784837', '#40575d', '#9d764d', '#454d43'][i]!
      ctx.fillRect(x - 21, 145 + i * 43, 40, 34)
      ctx.fillStyle = '#242b29'
      ctx.fillRect(x - 21, 173 + i * 43, 40, 7)
    }
  }
}
