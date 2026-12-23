/** Reuse the same turbulent spray at different scales across a salvo. */
const frames = new Map<number, OffscreenCanvas>()
let spray: OffscreenCanvas | undefined
let froth: OffscreenCanvas | undefined

function noise(i: number): number {
  const x = Math.sin(i * 17.239 + 3.92) * 43758.5453
  return x - Math.floor(x)
}

// A cloud of overlapping drops, dense and shadowed at the base. Patches of
// churned water use a wider spread and irregular gaps between the whitecaps.
function texture(surface: boolean): OffscreenCanvas {
  const canvas = new OffscreenCanvas(128, 128)
  const ctx = canvas.getContext('2d')!
  for (let i = 0; i < 560; i++) {
    const a = noise(i) * Math.PI * 2
    const distance = 49 * Math.sqrt(noise(i + 700)) * (surface ? 1 : .8)
    const x = 64 + Math.cos(a) * distance
    const y = 64 + Math.sin(a) * distance
    const size = (1 + noise(i + 1500) ** 3 * 13) * (surface ? .7 : 1.3)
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
  froth ??= texture(true)
  const r = radius * (.45 + 1.22 * Math.sqrt(t))
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(1, .49)
  ctx.rotate(seed + t * .15)
  ctx.globalAlpha *= (1 - t) ** 1.25
  ctx.drawImage(froth, -r, -r, r * 2, r * 2)
  ctx.restore()
}

// Each tick is baked once on demand. All jets and detached droplets follow
// their own ballistic path, even when the renderer skips simulation ticks.
function plumeFrame(frame: number): OffscreenCanvas {
  const cached = frames.get(frame)
  if (cached) return cached
  spray ??= texture(false)
  const canvas = new OffscreenCanvas(192, 192)
  const ctx = canvas.getContext('2d')!
  ctx.translate(96, 168)
  const t = (frame + .5) / 40
  for (let i = 0; i < 15; i++) {
    const side = noise(i) * 2 - 1
    const duration = .35 + .35 * (1 - Math.abs(side)) + .08 * noise(i + 16)
    const u = t / duration
    if (u >= 1) continue
    const lift = 4 * u * (1 - u)
    const height = 206 * duration ** 2 * lift
    const drift = 151 * side * t
    ctx.globalAlpha = Math.min(.43, (1 - u) * .64)
    for (let j = 0; j < 7; j++) {
      const fraction = (j + .5) / 7
      const x = drift * fraction + (noise(i * 7 + j) - .5) * (5 + 18 * t)
      const width = (14 + 30 * t) * (1.05 - fraction * .31)
      const h = width * .42 + height * .36
      ctx.drawImage(spray, x - width / 2, -height * fraction - h * .58, width, h)
    }
  }
  ctx.fillStyle = '#f1fbff'
  for (let i = 0; i < 215; i++) {
    const u = t / (.33 + noise(i + 9) * .45)
    if (u >= 1) continue
    const x = (noise(i) - .5) * (9 + 201 * t)
    const y = -4 * u * (1 - u) * (27 + 108 * noise(i + 200) ** 2)
    ctx.globalAlpha = .87 * (1 - u)
    const size = .65 + noise(i + 300) * 1.65
    ctx.fillRect(x, y, size, size + 3.5 * Math.abs(1 - 2 * u))
  }
  frames.set(frame, canvas)
  return canvas
}

export function drawWaterImpact(
  ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, t: number, seed: number,
): void {
  if (t < 0 || t >= 1 || radius <= 0 || typeof OffscreenCanvas === 'undefined') return
  drawSurfaceFoam(ctx, x, y, radius, t, seed)
  if (t >= .8) return
  ctx.save()
  ctx.translate(x, y)
  ctx.transform(Math.sin(seed) < 0 ? -1 : 1, 0, .16 * Math.cos(seed * 3), 1 + .15 * Math.sin(seed * 7), 0, 0)
  ctx.drawImage(plumeFrame(Math.floor(t * 40)), -1.5 * radius, -2.625 * radius, 3 * radius, 3 * radius)
  ctx.restore()
}
