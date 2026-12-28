import { drawDockEquipment, drawNavalStation } from './facility-chart'
import { IslandOverlays } from './island-overlays'
import { bluffAt, noise, smooth } from './coastal-relief'
import type { MapObstacle } from '../simulation/types'
import { islandCoast, type createIslandSurface } from './island-surface'

type Surface = ReturnType<typeof createIslandSurface>
type Tile = Omit<Surface, 'pixels'> & { canvas: HTMLCanvasElement }

// The isometric view is affine. Keep coast paths in world space so they follow
// the same projected contour while panning and zooming, including inlets.
function traceIsland(obstacle: MapObstacle) {
  const coast = islandCoast(obstacle)
  const land = new Path2D(), cliff = new Path2D(), rim = new Path2D()
  let width = 0, height = 0
  for (const [i, a] of coast.entries()) {
    const b = coast[(i + 1) % coast.length]!
    if (i === 0) land.moveTo(a.x, a.y)
    else land.lineTo(a.x, a.y)
    width = Math.max(width, Math.abs(a.x - obstacle.x))
    height = Math.max(height, Math.abs(a.y - obstacle.y))
    // Vary the width of the exposed shelf and the beach on long chart
    // edges. The waterline and the land clip retain the original points.
    const dx = b.x - a.x, dy = b.y - a.y
    const length = Math.hypot(dx, dy)
    const steps = Math.max(1, Math.ceil(length / 105))
    for (let j = 0; j < steps; j++) {
      const x = a.x + dx * j / steps, y = a.y + dy * j / steps
      const shift = obstacle.port ? 0 : 68 * (noise(x / 218, y / 229) - .5) / Math.max(110, length)
      if (i === 0 && j === 0) rim.moveTo(x + dy * shift, y - dx * shift)
      else rim.lineTo(x + dy * shift, y - dx * shift)
      if (bluffAt(x, -y) > .45) {
        cliff.moveTo(x, y)
        cliff.lineTo(x + dx / steps, y + dy / steps)
      }
    }
  }
  land.closePath()
  rim.closePath()
  return { land, cliff, rim, width, height }
}

type Project = (x: number, y: number) => [number, number]
const overscan = 128

function projection(project: Project) {
  const [x, y] = project(0, 0)
  const [eastX, eastY] = project(1024, 0), [southX, southY] = project(0, 1024)
  const a = (eastX - x) / 1024, b = (eastY - y) / 1024
  const c = (southX - x) / 1024, d = (southY - y) / 1024
  return { x, y, a, b, c, d, scale: Math.hypot(a, b) }
}

type Projection = ReturnType<typeof projection>

export class IslandTerrainRenderer {
  private layer?: HTMLCanvasElement
  private view?: Projection
  private obstacles?: readonly MapObstacle[]
  private readonly breakers: Path2D[] = []
  private readonly paths = new WeakMap<object, ReturnType<typeof traceIsland>>()
  private overlays?: IslandOverlays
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
          this.view = undefined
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

  render(ctx: CanvasRenderingContext2D, obstacle: MapObstacle, project: Project, tick: number) {
    this.renderAll(ctx, [obstacle], project, tick)
  }

  // Cache the projected coast, including one strip beyond the viewport.
  // Panning usually needs just one blit and the animated breaker crests.
  renderAll(ctx: CanvasRenderingContext2D, obstacles: readonly MapObstacle[], project: Project, tick: number) {
    if (!obstacles.length) return
    const view = projection(project)
    const { x, y, a, b, c, d, scale } = view
    const width = ctx.canvas.width + overscan * 2, height = ctx.canvas.height + overscan * 2
    const layer = this.layer ??= document.createElement('canvas')
    const last = this.view
    const overlays = this.overlays ??= new IslandOverlays(ctx, () => { this.view = undefined })
    if (obstacles !== this.obstacles || !last || layer.width !== width || layer.height !== height ||
        Math.abs(last.x - x) > overscan || Math.abs(last.y - y) > overscan ||
        Math.abs(last.a - a) + Math.abs(last.b - b) + Math.abs(last.c - c) + Math.abs(last.d - d) > 1e-8) {
      if (layer.width !== width || layer.height !== height) {
        layer.width = width
        layer.height = height
      }
      const brush = layer.getContext('2d')!
      brush.resetTransform()
      brush.clearRect(0, 0, width, height)
      brush.transform(a, b, c, d, x + overscan, y + overscan)
      this.breakers.length = 0
      for (const obstacle of obstacles) this.draw(brush, obstacle, view, overlays)
      this.view = view
      this.obstacles = obstacles
    }
    if (!this.breakers.length) return
    ctx.drawImage(layer, x - this.view!.x - overscan, y - this.view!.y - overscan)
    ctx.save()
    ctx.transform(a, b, c, d, x, y)
    ctx.lineJoin = 'round'
    ctx.lineWidth = Math.max(1 / scale, 15 + 4 * Math.sin(tick * .035))
    ctx.strokeStyle = overlays.surface.foam
    for (const coast of this.breakers) ctx.stroke(coast)
    ctx.restore()
  }

  private draw(ctx: CanvasRenderingContext2D, obstacle: MapObstacle, view: Projection, overlays: IslandOverlays) {
    const key = obstacle.points && obstacle.points.length >= 3 ? obstacle.points : obstacle
    let shape = this.paths.get(key)
    if (!shape) {
      shape = traceIsland(obstacle)
      this.paths.set(key, shape)
    }
    const { land, cliff, rim, width, height } = shape
    const { a, b, c, d, x, y, scale } = view
    const cx = obstacle.x * a + obstacle.y * c + x + overscan
    const cy = obstacle.x * b + obstacle.y * d + y + overscan
    const halfWidth = width * Math.abs(a) + height * Math.abs(c)
    const halfHeight = width * Math.abs(b) + height * Math.abs(d)
    const margin = Math.min(cx + halfWidth, cy + halfHeight,
      ctx.canvas.width - cx + halfWidth, ctx.canvas.height - cy + halfHeight)
    if (margin < -256) return
    this.request(key, obstacle)
    if (margin < -Math.max(12, scale * 90)) return
    this.breakers.push(land)
    const cached = this.tiles.get(key)
    const { surface } = overlays
    const beach = Math.min(88, .36 * Math.min(width, height))
    ctx.save()
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.strokeStyle = surface.shelf
    ctx.lineWidth = Math.max(6 / scale, beach * 2)
    ctx.stroke(rim)
    ctx.strokeStyle = '#48bea62e'
    ctx.lineWidth = Math.max(3 / scale, beach)
    ctx.stroke(land)
    ctx.strokeStyle = surface.shelf
    ctx.lineWidth = Math.max(1 / scale, beach * .44)
    ctx.stroke(land)
    ctx.fillStyle = '#39482c'
    ctx.fill(land)
    ctx.clip(land)
    if (cached) {
      const { minX, minY, spanX, spanY } = cached
      ctx.drawImage(cached.canvas, minX, minY, spanX, spanY)
      if (!obstacle.port && scale > .04) {
        ctx.fillStyle = surface.heath
        ctx.fill(land)
      }
      const canopy = !obstacle.port && scale > .04 && overlays.forest(ctx)
      if (canopy) {
        ctx.save()
        ctx.globalAlpha *= .82 * smooth(scale, .04, .14)
        ctx.fillStyle = canopy
        ctx.fill(land)
        ctx.restore()
      }
    }
    if (obstacle.port) {
      ctx.translate(obstacle.x, obstacle.y)
      drawNavalStation(ctx, scale)
    } else {
      ctx.strokeStyle = surface.beach
      ctx.lineWidth = beach * 1.55
      ctx.stroke(rim)
      ctx.strokeStyle = '#dfc98c71'
      ctx.lineWidth = beach * .72
      ctx.stroke(land)
      ctx.strokeStyle = '#4039339e'
      ctx.lineWidth = beach * .79
      ctx.stroke(cliff)
      ctx.strokeStyle = surface.cliff
      ctx.lineWidth = beach * 1.85
      ctx.stroke(cliff)
      ctx.strokeStyle = surface.beach
      ctx.lineWidth = beach * .32
      ctx.stroke(land)
    }
    ctx.restore()
    if (obstacle.port) drawDockEquipment(ctx, obstacle.x, obstacle.y)
  }
}
