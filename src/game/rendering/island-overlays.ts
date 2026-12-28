import canopyUrl from '../../assets/coast/canopy.png'
import { machineryAtlas } from './facility-chart'
import { hash, noise, smooth } from './coastal-relief'

// Project small surface patterns in world space, independent of the extent of the
// island. A single 256px relief map may otherwise cover the entire chart.
function repeat(ctx: CanvasRenderingContext2D, image: HTMLCanvasElement, step: number) {
  const pattern = ctx.createPattern(image, 'repeat')!
  pattern.setTransform(new DOMMatrix().scale(step))
  return pattern
}

function surfacePatterns(ctx: CanvasRenderingContext2D) {
  const size = 128, tile = document.createElement('canvas')
  tile.width = tile.height = size
  const brush = tile.getContext('2d')!
  const image = brush.createImageData(size, size)
  const levels = new Float32Array(size * size)
  for (let i = 0; i < levels.length; i++) {
    const x = i % size / size, y = Math.floor(i / size) / size
    levels[i] = .51 * noise(x * 6, y * 6, 6) + .29 * noise(x * 22, y * 22, 22) + .2 * hash(i, 46)
  }
  const pigment = (red: number, green: number, blue: number, opacity: number, step: number) => {
    for (let i = 0; i < levels.length; i++) {
      const grain = .65 * (levels[i]! - .5) + .35 * (hash(i, 33) - .5)
      const light = 1 + grain * 1.14
      image.data[i * 4] = red * light
      image.data[i * 4 + 1] = green * light
      image.data[i * 4 + 2] = blue * light
      image.data[i * 4 + 3] = opacity * smooth(grain, -.21, .14)
    }
    brush.putImageData(image, 0, 0)
    return repeat(ctx, tile, step)
  }
  return {
    heath: pigment(103, 97, 55, 99, 2.8),
    beach: pigment(187, 161, 107, 205, 1.8),
    cliff: pigment(105, 100, 89, 249, 1.6),
    shelf: pigment(40, 164, 144, 123, 4),
    foam: pigment(208, 243, 236, 239, 1.5),
  }
}

export class IslandOverlays {
  readonly surface: ReturnType<typeof surfacePatterns>
  private readonly crowns = new Image()
  private canopy?: CanvasPattern

  constructor(ctx: CanvasRenderingContext2D, refresh: () => void) {
    const equipment = machineryAtlas()
    if (!equipment?.complete) equipment?.addEventListener('load', refresh, { once: true })
    this.crowns.onload = refresh
    this.crowns.src = canopyUrl
    this.surface = surfacePatterns(ctx)
  }

  forest(ctx: CanvasRenderingContext2D) {
    if (!this.canopy && this.crowns.naturalWidth) {
      const tile = document.createElement('canvas')
      tile.width = tile.height = this.crowns.naturalWidth
      const shade = tile.getContext('2d')!
      // Cast short shadows behind the crowns once, including the wrap seams.
      for (const x of [4, 4 - tile.width]) for (const y of [2, 2 - tile.height]) {
        shade.drawImage(this.crowns, x, y)
      }
      shade.globalCompositeOperation = 'source-in'
      shade.fillStyle = '#0c1816b8'
      shade.fillRect(0, 0, tile.width, tile.height)
      shade.globalCompositeOperation = 'source-over'
      shade.drawImage(this.crowns, 0, 0)
      this.canopy = repeat(ctx, tile, 4.2)
    }
    return this.canopy
  }
}
