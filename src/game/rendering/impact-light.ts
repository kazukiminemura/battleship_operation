import type { Impact } from './energy-impacts'
import { drawBlast } from './blast-art'
import { drawGroundDebris } from './ground-art'

type Pen = CanvasRenderingContext2D
const turn = Math.PI * 2

function glow(ctx: Pen, radius: number, color: string, alpha: number, core = '#ffffff') {
  if (alpha <= 0) return
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, radius)
  gradient.addColorStop(0, core)
  gradient.addColorStop(.29, color)
  gradient.addColorStop(1, color + '00')
  ctx.globalAlpha = alpha
  ctx.fillStyle = gradient
  ctx.fillRect(-radius, -radius, 2 * radius, 2 * radius)
}

// Use the animated density of the baked gas as a corona, rather than a hard sphere.
function plasma(ctx: Pen, radius: number, color: string, alpha: number, age: number, seed: number) {
  if (alpha <= 0 || radius < 1) return
  ctx.save()
  ctx.globalAlpha = alpha * .62
  if (radius > 10) {
    ctx.filter = 'grayscale(1)'
    drawBlast(ctx, 0, radius * .16, radius * 3.15, .26 + Math.min(age, 20) * .014, seed)
    ctx.filter = 'none'
  }
  glow(ctx, radius * 1.1, color, alpha * .47)
  glow(ctx, radius * .42, '#dcfaff', alpha * .73)
  ctx.restore()
}

function shock(ctx: Pen, radius: number, t: number, color: string, aspect = 1) {
  if (t < 0 || t >= 1) return
  const r = radius * (.1 + .9 * Math.sqrt(t))
  ctx.save()
  ctx.scale(1, aspect)
  const front = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
  front.addColorStop(0, color + '00')
  front.addColorStop(.69, color + '00')
  front.addColorStop(.91, color + '40')
  front.addColorStop(.955, color + 'aa')
  front.addColorStop(1, color + '00')
  ctx.globalAlpha *= .66 * (1 - t)
  ctx.fillStyle = front
  ctx.fillRect(-r, -r, 2 * r, 2 * r)
  ctx.restore()
}

// Refract narrow strips of the WebGL scene only. The HUD is drawn afterwards.
function refract(ctx: Pen, scene: HTMLCanvasElement, hit: Impact) {
  const { radius, x, y, first, light } = hit
  if (!light || radius < 22 || !scene.width || !scene.height) return
  const sx = scene.width / ctx.canvas.width, sy = scene.height / ctx.canvas.height
  const step = radius / 8
  ctx.globalAlpha = .38 * light
  for (let i = -8; i < 8; i++) {
    const dy = i * step
    const w = Math.sqrt(radius ** 2 - (dy + step / 2) ** 2)
    const offset = step * Math.sin(i * 1.3 + first) * .42 * w / radius
    ctx.drawImage(scene, (x - w) * sx, (y + dy) * sy, 2 * w * sx, step * sy,
      -w + offset, dy, w * 2, step)
  }
}

function laser(ctx: Pen, hit: Impact) {
  const { age, radius, heat, light, seed } = hit
  const r = radius * (.29 + .55 * heat)
  if (hit.event.type === 'weapon.hit') {
    ctx.globalAlpha = .85 * (1 - hit.progress)
    ctx.fillStyle = '#180f0c'
    ctx.beginPath()
    ctx.ellipse(0, 0, r * .55, r * .27, seed, 0, turn)
    ctx.fill()
    glow(ctx, r * .58, '#e43805', .9 * (1 - hit.progress) ** 3, '#ffb434')
  }
  if (age > 6 && radius > 12) {
    ctx.save()
    ctx.translate(Math.sin(seed + age * .11) * r * .25, -age * radius * .022)
    glow(ctx, r * (1 + age / 30), '#53535a', .6 * Math.sin(Math.PI * (age - 6) / 46), '#28272c')
    ctx.restore()
  }
  ctx.globalCompositeOperation = 'lighter'
  if (!light) return
  ctx.save()
  ctx.scale(1.55, 1.28)
  glow(ctx, r * 2.3, hit.visual?.color ?? '#ffac32', light * .6)
  for (let i = 0; i < 7; i++) {
    ctx.save()
    ctx.translate((i - 3) * r * .22, -r * (.42 + .31 * Math.sin(i * 11 + age * .76 + seed)))
    glow(ctx, r * (.65 + .22 * Math.cos(i * 8 + seed)), '#ffe699', light)
    ctx.restore()
  }
  ctx.restore()
  glow(ctx, r * .79, '#ffba4f', light)
  if (r > 10) {
    ctx.globalAlpha = light * .47
    drawBlast(ctx, 0, 0, r * 2.1, .18 + age * .013, seed)
  }
  glow(ctx, r * .32, '#fffaf4', light)
}

function wave(ctx: Pen, hit: Impact, reduced: boolean) {
  const { first, age, radius, light, seed } = hit
  const expand = Math.min(1, first / 13)
  const r = radius * (.14 + .86 * Math.sqrt(expand))
  const elapsed = first - 12
  if (elapsed >= 0 && elapsed < 46) {
    ctx.globalAlpha = .92
    drawBlast(ctx, 0, 0, radius * 2.8, elapsed / 46, seed)
  }
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = light
  for (let i = 0; i < 3; i++) shock(ctx, radius * 2, (first - i * 5) / 24, '#80eaff', .62)
  glow(ctx, radius * 2.1, '#1667bc', light * .67)
  const sphere = light * Math.max(0, 1 - Math.max(0, first - 14) / 13)
  glow(ctx, r * 1.48, '#39bcff', sphere * .48)
  plasma(ctx, r, '#40bdff', sphere, first, seed)
  if (reduced || radius < 22 || sphere <= 0) return
  // Unequal channels with finer side branches, fading into the surrounding haze.
  const phase = Math.floor(age / 2)
  for (let i = 0; i < 6; i++) {
    const a = seed + i * 2.4
    const length = r * (1.16 + .51 * Math.sin(seed + i * 72 + phase))
    const dx = Math.cos(a), dy = Math.sin(a)
    ctx.beginPath()
    ctx.moveTo(dx * r * .42, dy * r * .42)
    for (let j = 1; j <= 21; j++) {
      const d = r * .42 + length * j / 21
      const bend = r * (.068 * Math.sin(phase + j * 17 + a) + .13 * Math.sin(j * .54 + seed + i))
      const x = d * dx - bend * dy, y = d * dy + bend * dx
      ctx.lineTo(x, y)
      if (j === 8 || j === 16) {
        ctx.lineTo(x + .12 * r * (dx + dy), y + .12 * r * (dy - dx))
        ctx.lineTo(x + .24 * r * dx + .17 * r * dy, y + .24 * r * dy - .17 * r * dx)
        ctx.moveTo(x, y)
      }
    }
    ctx.globalAlpha = sphere * (.53 + .26 * Math.sin(a + phase))
    ctx.strokeStyle = '#2886ea69'
    ctx.lineWidth = 3.5
    ctx.stroke()
    ctx.strokeStyle = '#bcecff'
    ctx.lineWidth = .83
    ctx.stroke()
  }
}

// Short hot filaments for photons; forked, kinked paths for charged particles.
function filaments(ctx: Pen, count: number, radius: number, phase: number, electric = false) {
  ctx.beginPath()
  for (let i = 0; i < count; i++) {
    const a = phase + turn * i / count
    const d = radius * (.85 + .15 * Math.sin(phase + i * 37))
    const x = d * Math.cos(a), y = d * Math.sin(a)
    ctx.moveTo(x * .17, y * .17)
    if (electric) {
      for (let k = 2; k < 10; k++) {
        const bend = .084 * Math.sin(phase * 53 + k * 81 + i * 4)
        ctx.lineTo(x * k / 10 - y * bend, y * k / 10 + x * bend)
        if (k === 6) {
          ctx.lineTo(x * .78 + y * .16, y * .78 - x * .16)
          ctx.moveTo(x * .6 - y * bend, y * .6 + x * bend)
        }
      }
    } else ctx.lineTo(x * .48 - y * .025, y * .48 + x * .025)
    ctx.lineTo(x, y)
    if (!electric) {
      ctx.lineTo(x * .48 + y * .025, y * .48 - x * .025)
      ctx.closePath()
    }
  }
  if (electric) ctx.stroke()
  else ctx.fill()
}

// Keep the heavier silhouettes in the close view. Far impacts retain their spectrum.
function signature(ctx: Pen, hit: Impact) {
  const { visual, radius: r, age, light, seed } = hit
  if (!visual || light <= 0 || r < 11) return
  const { family, index: n, color, tier } = visual
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = light * .88
  ctx.fillStyle = ctx.strokeStyle = color
  ctx.lineWidth = .7 + .18 * tier
  const u = age / 18
  const phase = seed + age * .12
  switch (family) {
    case 'LP':
      if (n === 3) filaments(ctx, 6, r * 1.4, hit.angle)
      else if (n === 2) shock(ctx, r * 1.42, u, color, .55)
      break
    case 'LA':
      filaments(ctx, n === 1 ? 4 : 8, r * 1.57, phase)
      if (n === 2) shock(ctx, r * 1.2, age / 15, color, .48)
      break
    case 'LR':
      // Single, diffuse, focusing, then precessing rings.
      for (let i = 0; i < (n === 1 ? 1 : 3); i++) {
        if (n === 4) ctx.rotate(phase + turn / 3)
        shock(ctx, r * (1.7 - i * .38), n === 3 ? .98 - u : u, color, n === 4 ? .45 : .8)
      }
      break
    case 'LB':
      filaments(ctx, 2 + n * 2, r * (1 + n * .13), phase)
      if (n >= 4) shock(ctx, r * 1.8, u, color)
      break
    case 'EX':
      if (n === 1) filaments(ctx, 5, r, phase, true)
      if (n === 2) {
        ctx.rotate(hit.angle)
        ctx.scale(1.5, .54)
        filaments(ctx, 11, r, phase)
      }
      if (n === 3) filaments(ctx, 4, r * 1.88, Math.PI / 4)
      if (n === 4) {
        ctx.beginPath()
        for (let i = 0; i < 3; i++) {
          const a = hit.angle + i * turn / 3
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
        }
        ctx.closePath()
        ctx.stroke()
        filaments(ctx, 3, r * 1.55, hit.angle)
      }
      break
    case 'CP':
      if (n === 3) {
        ctx.rotate(hit.angle)
        ctx.scale(1.58, .53)
      }
      filaments(ctx, n + 3, r * 1.52, phase, true)
      if (n === 4) {
        ctx.rotate(phase)
        shock(ctx, r * 1.67, age / 25, color, .42)
      }
      break
    case 'PL':
      for (let i = 0; i < n + 1; i++) {
        const a = phase + i * turn / (n + 1)
        const d = r * (n === 3 ? 1.2 * (1 - hit.progress) : n === 4 ? .45 + u : .44)
        ctx.save()
        ctx.translate(Math.cos(a) * d, Math.sin(a) * d)
        glow(ctx, r * .45, color, light * .74)
        ctx.restore()
      }
      break
    case 'BE':
      ctx.rotate(hit.angle)
      ctx.scale(1, n === 1 ? .21 : .68)
      filaments(ctx, 2 * n + 2, r * 1.7, 0)
      if (n === 3) shock(ctx, r * 1.82, age / 23, color)
      break
    case 'RG':
    case 'RC':
      ctx.rotate(hit.angle)
      for (let i = 1; i < n + (family === 'RC' ? 3 : 0); i++) {
        ctx.translate(r * .29, 0)
        shock(ctx, r * (1.5 - .16 * i), age / 14, color, .35)
      }
      if (family === 'RC') filaments(ctx, n * 5, r * 1.8, phase, true)
      break
    case 'GW':
      if (n === 2) filaments(ctx, 18, r * 1.92, phase)
      break
  }
  ctx.restore()
}

function particle(ctx: Pen, hit: Impact) {
  const { visual, age, radius: r, light, seed } = hit
  if (!visual || !light) return
  const { family, index, color } = visual
  const gravity = hit.gravityWell
  const annihilation = family === 'BE' && index === 4
  const t = hit.progress
  const collapse = gravity ? .68 : .32
  const dark = (gravity || annihilation) && t < collapse
  const size = dark ? 1 - t / collapse : .42 + .53 * Math.sin(t * Math.PI)
  if (gravity || annihilation) {
    shock(ctx, r * 1.95, dark ? .97 * size : (t - collapse) / (1 - collapse), color, .64)
  } else shock(ctx, r * 1.7, t, color, family === 'CP' ? .56 : 1)
  glow(ctx, r * 1.6, color, light * .62)
  if (dark) {
    ctx.globalCompositeOperation = 'source-over'
    glow(ctx, r * size, '#080217', Math.min(1, light * 2), '#030009')
    ctx.globalCompositeOperation = 'lighter'
  } else if (family === 'PL' || annihilation) {
    plasma(ctx, r * size, color, light, age, seed)
  } else glow(ctx, r * size, color, light)
}

export function drawImpact(ctx: Pen, hit: Impact, scene: HTMLCanvasElement | undefined, reduced: boolean) {
  const { x, y, radius: r, age, kind, light } = hit
  ctx.save()
  ctx.translate(x, y)
  if (scene && (kind === 'wave' || kind === 'laser' || hit.visual?.family === 'GW')) refract(ctx, scene, hit)
  if (hit.event.targetId?.startsWith('building.') && age < 16 && !reduced) {
    ctx.globalAlpha = 1
    drawGroundDebris(ctx, r * 2, age / 24, hit.seed)
  }
  if (kind === 'laser') laser(ctx, hit)
  else if (kind === 'wave') wave(ctx, hit, reduced)
  else {
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = light
    if (kind === 'particle') particle(ctx, hit)
    else if (kind === 'pulse') {
      shock(ctx, r * 1.9, age / 13, '#f997ff')
      glow(ctx, r * 1.65, hit.visual?.color ?? '#8c34ff', light)
      const size = r * (.25 + .47 * Math.sin(Math.PI * age / 15))
      plasma(ctx, size, '#ff59ec', light, age, hit.seed)
    } else {
      ctx.rotate(hit.angle)
      shock(ctx, r * 1.6, age / 12, '#e5ff93', .83)
      // A thin exit streak travels past the impact, independent of damage.
      if (hit.event.type === 'weapon.hit' && age < 9) {
        ctx.fillStyle = '#faffad'
        ctx.beginPath()
        ctx.ellipse(r * (.5 + age * .12), 0, r * 1.25, r * .048, 0, 0, turn)
        ctx.fill()
      }
      glow(ctx, r, hit.visual?.color ?? '#adf418', light)
      glow(ctx, r * .47, '#f8ffff', light)
      ctx.rotate(-hit.angle)
    }
  }
  if (!reduced && kind !== 'wave') signature(ctx, hit)
  if (hit.first < 4 && !reduced) {
    ctx.globalCompositeOperation = 'lighter'
    ctx.scale(1.9, .18)
    glow(ctx, r * 1.2, '#edfcff', light * (1 - hit.first / 4))
  }
  ctx.restore()
}
