import { loadSpriteSheet } from './canvas-utils'
import type { ChaseCamera } from './chase-camera'
import waterUrl from '../../assets/water/water.png'
import { chaseArt, moonlitSheet } from './chase-art'

const { image: tacticalWater, ready: waterReady } = loadSpriteSheet(waterUrl)
export { waterReady }

let froth: OffscreenCanvas | undefined
let breaker: OffscreenCanvas | undefined
let mist: OffscreenCanvas | undefined

interface ImpactProjection {
  volumetric?: boolean
  night?: boolean
  chase: ChaseCamera
  pos: { x: number; y: number }
  radius: number // world distance, after the near-camera size limit
  tilt: number
}

function noise(i: number): number {
  const x = Math.sin(i * 17.239 + 3.92) * 43758.5453
  return x - Math.floor(x)
}

// Leave irregular gaps between the whitecaps.
function foamTexture(ring = false): OffscreenCanvas {
  const canvas = new OffscreenCanvas(128, 128)
  const ctx = canvas.getContext('2d')!
  for (let i = 0; i < 560; i++) {
    const a = noise(i) * Math.PI * 2
    const distance = ring ? 47 - 8 * noise(i + 700) ** 2 + 1.3 * Math.sin(11 * a) : 49 * Math.sqrt(noise(i + 700))
    const x = 64 + Math.cos(a) * distance
    const y = 64 + Math.sin(a) * distance
    const size = (1 + noise(i + 1500) ** 3 * (ring ? 7 : 13)) * .7
    const density = Math.max(0, (ring ? .52 : 1 - distance / 50) + .27 * Math.sin(.19 * x + Math.cos(.13 * y)))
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

// Soft, shaded water suspended between the individual sheets of spray.
// The upper left edge catches the light, the dense base stays blue-grey.
function mistTexture(): OffscreenCanvas {
  const canvas = new OffscreenCanvas(128, 128)
  const ctx = canvas.getContext('2d')!
  for (let i = 0; i < 180; i++) {
    const v = noise(i)
    const x = 64 + (noise(i + 200) - .5) * (42 + 44 * v)
    const y = 16 + v * 96
    const r = 6 + noise(i + 400) * 12
    const shade = Math.round(211 - 64 * v - .7 * (x - 64) + 30 * (noise(i + 600) - .5))
    const cloud = ctx.createRadialGradient(x, y, 0, x, y, r)
    const rgb = `rgba(${shade - 14},${shade + 10},${shade + 21}`
    cloud.addColorStop(0, rgb + ',.76)')
    cloud.addColorStop(1, rgb + ',0)')
    ctx.fillStyle = cloud
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  return canvas
}

export function drawSurfaceFoam(
  ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, t: number, seed: number, tilt = .49,
): void {
  if (t < 0 || t >= 1 || radius <= 0 || typeof OffscreenCanvas === 'undefined') return
  froth ??= foamTexture()
  const r = radius * (.45 + 1.22 * Math.sqrt(t))
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(1, tilt)
  ctx.rotate(seed + t * .15)
  ctx.globalAlpha *= (1 - t) ** 1.25
  ctx.drawImage(froth, -r, -r, r * 2, r * 2)
  ctx.restore()
}

const proportions = {
  column: { width: 2.65, height: 2.94 },
  rail: { width: 2.08, height: 4.95 },
  fan: { width: 4, height: 2.35 },
  spray: { width: 1.8, height: 2.22 },
}

// The beam scoops out a trough, pushing white water to its lip. The rim
// continues outwards as the displaced sea collapses back into the centre.
function drawWaveTrough(ctx: CanvasRenderingContext2D, radius: number, t: number, tilt: number, seed: number) {
  const r = radius * (.23 + 2.38 * Math.sqrt(t))
  ctx.save()
  ctx.scale(1, tilt)
  ctx.globalAlpha *= (1 - t) ** 1.2
  if (radius > 10) {
    const sea = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
    sea.addColorStop(0, '#06305500')
    sea.addColorStop(.69, '#0219347a')
    sea.addColorStop(.87, '#042039a8')
    sea.addColorStop(.95, '#52d6f844')
    sea.addColorStop(1, '#bdfbff00')
    ctx.fillStyle = sea
    ctx.fillRect(-r, -r, r * 2, r * 2)
  }
  if (typeof OffscreenCanvas !== 'undefined') {
    breaker ??= foamTexture(true)
    ctx.rotate(seed + t * .12)
    const edge = r * 64 / 46
    ctx.drawImage(breaker, -edge, -edge, 2 * edge, 2 * edge)
  }
  ctx.restore()
  if (radius > 10) {
    drawRipple(ctx, radius * 1.42, t, seed, tilt)
    drawRipple(ctx, radius * .92, (t - .24) / .76, seed + 1, tilt)
  }
}

// An expanding bow of whitewater, then a second ring when the spray falls back.
function drawRipple(ctx: CanvasRenderingContext2D, radius: number, age: number, seed: number, tilt?: number) {
  if (age < 0) return
  const size = radius * (.19 + 1.66 * Math.sqrt(age))
  ctx.save()
  ctx.globalAlpha *= Math.min(1, 2 * (1 - age)) * .72
  if (tilt !== undefined && typeof OffscreenCanvas !== 'undefined') {
    breaker ??= foamTexture(true)
    ctx.scale(1, tilt)
    ctx.rotate(seed)
    // The foam ridge is 46 px from the centre of the cached 128 px texture.
    const r = size * 64 / 46
    ctx.drawImage(breaker, -r, -r, 2 * r, 2 * r)
  } else {
    ctx.lineWidth = Math.max(.7, radius * .06 * (1 - age))
    ctx.strokeStyle = '#b0efff'
    ctx.beginPath()
    ctx.ellipse(0, 0, size, size * (tilt ?? .45), 0, 0, 2 * Math.PI)
    ctx.stroke()
  }
  ctx.restore()
}

// Spray arcs across the sea in world space. Batch the streaks into a single
// path and use the same trajectories every frame, including on pause.
function drawDroplets(ctx: CanvasRenderingContext2D, projection: ImpactProjection, t: number, seed: number,
  width: number, height: number, radiusPx: number) {
  const { chase, pos, radius } = projection
  ctx.save()
  ctx.globalAlpha *= .58 * Math.min(1, (.8 - t) * 4)
  ctx.lineWidth = Math.min(1.8, .7 + radiusPx * .008)
  ctx.lineCap = 'round'
  ctx.strokeStyle = projection.night ? '#a2c9eb' : '#e8faff'
  ctx.beginPath()
  for (let i = 0; i < 32; i++) {
    const speed = .45 + .55 * noise(seed + i)
    const u = (t - noise(seed + i + 64) * .09) / (.7 * speed)
    if (u <= 0 || u >= 1) continue
    const angle = seed + i * 2.4
    const reach = width * (.28 + .36 * noise(seed + i + 32))
    const dx = reach * Math.cos(angle), dy = reach * Math.sin(angle)
    const peak = height * .82 * speed * speed
    const at = (p: number) => chase.project(pos.x + dx * p, pos.y + dy * p, 4 * peak * p * (1 - p))
    if (chase.forwardDistance(pos.x + dx * u, pos.y + dy * u) <= radius * .5) continue
    ctx.moveTo(...at(Math.max(0, u - .01)))
    ctx.lineTo(...at(u))
  }
  ctx.stroke()
  ctx.restore()
}

export function drawWaterImpact(
  ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, t: number, seed: number,
  kind: keyof typeof proportions | 'wave' = 'column', projection?: ImpactProjection, chartTilt = .49,
): void {
  if (t < 0 || t >= 1 || radius <= 0) return
  if (kind === 'wave') {
    ctx.save()
    ctx.translate(x, y)
    drawWaveTrough(ctx, radius, t, projection?.tilt ?? chartTilt, seed)
    ctx.restore()
    return
  }
  const { width, height } = proportions[kind]
  const detailed = projection && radius >= 12 && kind !== 'spray' && t < .8
  ctx.save()
  if (projection?.night) ctx.globalAlpha *= .58
  drawSurfaceFoam(ctx, x, y, radius, t, seed, projection?.tilt)
  ctx.translate(x, y)
  drawRipple(ctx, radius, t, seed, projection?.tilt ?? chartTilt)
  if (kind !== 'spray') drawRipple(ctx, radius * .72, (t - .46) / .54, seed + 1, projection?.tilt ?? chartTilt)
  const water = projection && chaseArt().water
  const sheet = water?.complete && water.naturalWidth ? water : tacticalWater
  if (t < .8 && sheet?.complete && sheet.naturalWidth) {
    const frame = Math.floor(t * 40)
    if (projection) {
      const { chase, pos } = projection
      const [tx, ty] = chase.project(pos.x, pos.y, projection.radius)
      ctx.transform(1, 0, (x - tx) / radius, (y - ty) / radius, 0, 0)
    }
    ctx.globalAlpha *= Math.min(1, (.8 - t) * 4)
    ctx.transform(Math.sin(seed) < 0 ? -1 : 1, 0, .09 * Math.cos(seed * 3), 1 + .05 * Math.sin(seed * 7), 0, 0)
    if (projection?.volumetric) ctx.globalAlpha *= .86
    const spray = detailed && typeof OffscreenCanvas !== 'undefined'
    const w = width * radius, h = height * radius
    if (spray) {
      mist ??= mistTexture()
      // Rise sharply, then fall with the heavy spray before the haze clears.
      const rise = .1 + .8 * Math.sin(Math.PI * Math.min(1, t / .71))
      const span = w * (.22 + .46 * Math.sqrt(t))
      ctx.save()
      ctx.globalAlpha *= Math.min(1, (.8 - t) * 2.1)
      ctx.drawImage(mist, -span / 2, -h * rise * .92, span, h * rise)
      ctx.restore()
      ctx.globalAlpha *= .76
    }
    // Both atlases use the same waterline. The chase frames are 1.5x denser.
    const sw = sheet.naturalWidth / 8, sh = sw * 192 / 160
    const art = projection?.night ? moonlitSheet(sheet) : sheet
    const plume = (index: number, w: number, h: number) => ctx.drawImage(art,
      index % 8 * sw, Math.floor(index / 8) * sh, sw, sh, -w / 2, -170 / 192 * h, w, h)
    plume(frame, w, h)
    // An early low fan breaks outwards ahead of the tall central column.
    if ((detailed || (kind === 'rail' && radius >= 12)) && t < .4) {
      ctx.save()
      ctx.scale(-1, 1)
      ctx.globalAlpha *= .85 * (1 - t / .4)
      plume(Math.floor(t * 80), w * (kind === 'rail' ? 2.25 : 1.45), h * (kind === 'rail' ? .21 : .32))
      ctx.restore()
    }
    if (spray && mist) {
      const spread = w * (.55 + 1.2 * t)
      const haze = h * Math.min(.27, .05 + t)
      ctx.globalAlpha *= .45
      ctx.drawImage(mist, -spread / 2, -.9 * haze, spread, haze)
    }
  }
  ctx.restore()
  if (detailed && !projection.volumetric) drawDroplets(ctx, projection, t, seed, width * projection.radius, height * projection.radius, radius)
}
