import { loadSpriteSheet } from './canvas-utils'
import waterUrl from '../../assets/water/water.png'

const { image: sheet, ready: waterReady } = loadSpriteSheet(waterUrl)
export { waterReady }

let froth: OffscreenCanvas | undefined

function noise(i: number): number {
  const x = Math.sin(i * 17.239 + 3.92) * 43758.5453
  return x - Math.floor(x)
}

// Leave irregular gaps between the whitecaps.
function foamTexture(): OffscreenCanvas {
  const canvas = new OffscreenCanvas(128, 128)
  const ctx = canvas.getContext('2d')!
  for (let i = 0; i < 560; i++) {
    const a = noise(i) * Math.PI * 2
    const distance = 49 * Math.sqrt(noise(i + 700))
    const x = 64 + Math.cos(a) * distance
    const y = 64 + Math.sin(a) * distance
    const size = (1 + noise(i + 1500) ** 3 * 13) * .7
    const density = Math.max(0, 1 - distance / 50 + .27 * Math.sin(.19 * x + Math.cos(.13 * y)))
    const shade = Math.min(255, 193 + .88 * (64 - y) + 51 * (noise(i + 2200) - .5))
    const color = 'rgba(' + shade + ',' + (shade + 18) + ',' + (shade + 24)
    const g = ctx.createRadialGradient(x, y, 0, x, y, size)
    g.addColorStop(0, color + ',' + Math.min(1, density * 1.4) + ')')
    g.addColorStop(1, color + ',0)')
    ctx.fillStyle = g
    ctx.fillRect(x - size, y - size, size * 2, size * 2)
  }
  return canvas
}

export function drawSurfaceFoam(
  ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, t: number, seed: number,
): void {
  if (t < 0 || t >= 1 || radius <= 0 || typeof OffscreenCanvas === 'undefined') return
  froth ??= foamTexture()
  const r = radius * (.45 + 1.22 * Math.sqrt(t))
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(1, .49)
  ctx.rotate(seed + t * .15)
  ctx.globalAlpha *= (1 - t) ** 1.25
  ctx.drawImage(froth, -r, -r, r * 2, r * 2)
  ctx.restore()
}

const proportions = {
  column: { width: 2.65, height: 2.94 },
  fan: { width: 4, height: 2.35 },
  spray: { width: 1.8, height: 2.22 },
}

// An expanding bow of whitewater, then a second ring when the spray falls back.
function drawRipple(ctx: CanvasRenderingContext2D, radius: number, age: number) {
  if (age < 0) return
  const size = radius * (.19 + 1.66 * Math.sqrt(age))
  ctx.save()
  ctx.globalAlpha *= Math.min(1, 2 * (1 - age)) * .72
  ctx.lineWidth = Math.max(.7, radius * .06 * (1 - age))
  ctx.strokeStyle = '#b0efff'
  ctx.beginPath()
  ctx.ellipse(0, 0, size, size * .45, 0, 0, 2 * Math.PI)
  ctx.stroke()
  ctx.restore()
}

export function drawWaterImpact(
  ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, t: number, seed: number,
  kind: keyof typeof proportions = 'column',
): void {
  if (t < 0 || t >= 1 || radius <= 0) return
  drawSurfaceFoam(ctx, x, y, radius, t, seed)
  ctx.save()
  ctx.translate(x, y)
  drawRipple(ctx, radius, t)
  if (kind !== 'spray') drawRipple(ctx, radius * .72, (t - .46) / .54)
  if (t < .8 && sheet?.complete && sheet.naturalWidth) {
    const frame = Math.floor(t * 40)
    const height = radius * proportions[kind].height
    const width = radius * proportions[kind].width
    ctx.globalAlpha *= Math.min(1, (.8 - t) * 4)
    ctx.transform(Math.sin(seed) < 0 ? -1 : 1, 0, .09 * Math.cos(seed * 3), 1 + .05 * Math.sin(seed * 7), 0, 0)
    // The waterline is 22 pixels above each frame's lower edge.
    ctx.drawImage(sheet, frame % 8 * 160, Math.floor(frame / 8) * 192, 160, 192,
      -width / 2, -170 / 192 * height, width, height)
  }
  ctx.restore()
}
