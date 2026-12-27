import { roundRect } from '../rendering/canvas-utils'

interface ButtonRegion<T> { id: T; x: number; y: number; w: number; h: number }

export abstract class MissionScreen<T> {
  protected readonly ctx: CanvasRenderingContext2D
  protected regions: ButtonRegion<T>[] = []
  protected hovered: T | null = null

  constructor(protected readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!
  }

  private readonly onMove = (event: MouseEvent) => {
    this.hovered = this.buttonAt(event)
  }

  attach(): void {
    this.canvas.addEventListener('mousemove', this.onMove)
  }

  detach(): void {
    this.canvas.removeEventListener('mousemove', this.onMove)
    this.regions = []
    this.hovered = null
  }

  protected buttonAt(event: MouseEvent): T | null {
    const rect = this.canvas.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    return this.regions.find(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)?.id ?? null
  }
}

export function drawMissionBackground(ctx: CanvasRenderingContext2D, W: number, H: number, waveAlpha: number) {
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#020d1a')
  bg.addColorStop(1, '#051e38')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  ctx.strokeStyle = `rgba(30,80,130,${waveAlpha})`
  ctx.lineWidth = 1
  for (let y = 60; y < H; y += 40) {
    ctx.beginPath()
    for (let x = 0; x <= W; x += 8) {
      const wy = y + Math.sin(x * 0.018) * 4
      if (x === 0) ctx.moveTo(x, wy)
      else ctx.lineTo(x, wy)
    }
    ctx.stroke()
  }
}

export function drawMissionPanel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = 'rgba(10,24,46,0.85)'
  roundRect(ctx, x, y, w, h, 12)
  ctx.fill()
  ctx.strokeStyle = '#1e3a5f'
  ctx.lineWidth = 1
  roundRect(ctx, x, y, w, h, 12)
  ctx.stroke()
}
