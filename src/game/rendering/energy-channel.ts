import type { SpecialVisual } from './special-visuals'

type Pen = CanvasRenderingContext2D
const turn = Math.PI * 2

// Local origin is the projected projectile head. Only continuous optics span the full ray.
export function drawChannel(ctx: Pen, x: number, y: number, tx: number, ty: number,
  beam: boolean, strength: number, phase: number, scale: number,
  showSource: boolean, visual?: SpecialVisual, wakeLimit = 156 * scale) {
  const distance = Math.hypot(tx - x, ty - y)
  if (distance < .1) return
  const angle = Math.atan2(ty - y, tx - x)
  ctx.save()
  ctx.translate(tx, ty)
  ctx.rotate(angle)
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = strength
  if (visual?.impact === 'particle') {
    packet(ctx, Math.min(distance, (76 + 15 * visual.tier) * scale), phase, scale, visual)
  } else if (visual?.impact === 'pulse') {
    pulse(ctx, distance, phase, scale, visual)
  } else if (!beam) {
    railWake(ctx, Math.min(distance, wakeLimit), phase, scale, visual)
  } else {
    const r = laser(ctx, distance, phase, scale, visual)
    if (showSource) {
      ctx.translate(-distance, 0)
      ctx.rotate(-angle)
      sourceFlare(ctx, r, false, visual?.color)
    }
  }
  ctx.restore()
}

function ring(ctx: Pen, x: number, width: number, height: number, tilt = 0) {
  ctx.beginPath()
  ctx.ellipse(x, 0, width, height, tilt, 0, turn)
  ctx.stroke()
}

// Bounded samples even on a nearly clipped perspective ray.
function strands(ctx: Pen, length: number, phase: number, size: number, count: number, cycles: number) {
  ctx.beginPath()
  for (let i = 0; i < count; i++) {
    ctx.moveTo(0, 0)
    for (let j = 1; j <= 32; j++) {
      const u = j / 32
      const y = Math.sin(turn * (i / count + cycles * u) + phase * .57)
      ctx.lineTo(-length * u, size * y * Math.sin(Math.PI * u))
    }
  }
  ctx.stroke()
}

function radiance(ctx: Pen, r: number, color: string) {
  const orb = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
  orb.addColorStop(0, '#ffffff')
  orb.addColorStop(.38, color)
  orb.addColorStop(1, color + '00')
  ctx.fillStyle = orb
  ctx.fillRect(-r, -r, r * 2, r * 2)
}

function pulse(ctx: Pen, distance: number, phase: number, scale: number, v: SpecialVisual) {
  const aa = v.family === 'LA'
  const length = aa ? Math.min(distance, scale * (44 + 19 * v.index)) : distance
  const trail = ctx.createLinearGradient(-length, 0, 0, 0)
  trail.addColorStop(0, v.color + (aa ? '00' : '50'))
  trail.addColorStop(.75, v.color)
  trail.addColorStop(1, '#ffffff')
  ctx.strokeStyle = trail
  ctx.lineWidth = scale * (aa ? 1.5 : 3)
  ctx.beginPath()
  ctx.moveTo(-length, 0)
  ctx.lineTo(0, 0)
  ctx.stroke()
  if (aa && v.index === 2) strands(ctx, length, phase, scale * 6, 2, 1)
  if (!aa) ring(ctx, -length * .13, 3 * scale, 9 * scale)
  radiance(ctx, scale * (aa ? 7 + 3 * v.index : 14), v.color)
  ctx.fillStyle = '#fff9fa'
  ctx.beginPath()
  ctx.ellipse(0, 0, scale * (aa ? 9 : 6), scale * (aa ? 2 : 4), 0, 0, turn)
  ctx.fill()
}

function laser(ctx: Pen, length: number, phase: number, scale: number, v?: SpecialVisual) {
  const focused = v?.family === 'LR' && v.index === 3
  const width = !v || focused ? 2 * scale : (.68 + v.tier * .4) * scale
  const color = v?.color ?? '#ffdc7b'
  const r = 6.5 * width
  const glow = ctx.createLinearGradient(0, -r, 0, r)
  for (const t of [0, 1]) {
    glow.addColorStop(t, color + '00')
    glow.addColorStop(.26 + t * .48, color + '3a')
    glow.addColorStop(.39 + t * .22, color + 'ea')
  }
  glow.addColorStop(.5, '#ffffff')
  ctx.fillStyle = glow
  ctx.fillRect(-length, -r, length, r * 2)
  ctx.fillStyle = '#fffef2'
  ctx.fillRect(-length, -width, length, 2 * width)
  if (!v || length < 8) return r
  ctx.strokeStyle = color
  ctx.lineWidth = 1.5 * scale
  const { family, index } = v
  if (family === 'LR') {
    const rings = Math.min(12, Math.ceil(length / (40 * scale)))
    for (let i = 0; i < rings; i++) {
      const u = (i + 1 - (phase * .13 % 1)) / (rings + 1)
      const radius = r * (index === 2 ? 2.4 - 2 * u : focused ? .45 + 1.65 * u : 1.25)
      ring(ctx, -length * u, radius * .35, radius, index === 4 ? Math.sin(phase * .3 + i) * .8 : 0)
    }
  } else if (family === 'EX' && index === 4) {
    // Two lateral rays converge on the central beam at the actual contact.
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(-length, side * Math.min(length * .19, 26 * scale))
      ctx.lineTo(0, 0)
      ctx.stroke()
    }
  } else if (family === 'LB') {
    for (let i = 0; i < index; i++) {
      const u = (i + 1 - (phase * .09 % 1)) / index
      ring(ctx, -length * u, width * 2, r, .6 * Math.sin(phase * .2))
    }
    if (index >= 4) strands(ctx, length, phase, r, index - 2, 1.5)
  } else if (family === 'EX') {
    strands(ctx, length, phase, r * 1.25, index, index === 2 ? .5 : 3)
  } else if (index === 3) strands(ctx, length, phase, r, 2, .5)
  return r
}

function packet(ctx: Pen, length: number, phase: number, scale: number, v: SpecialVisual) {
  const { family, color, index, tier } = v
  const radius = (4 + 1.65 * tier) * scale
  const gravity = family === 'GW' && index === 1
  const antimatter = family === 'BE' && index === 4
  const trail = ctx.createLinearGradient(-length, 0, 0, 0)
  trail.addColorStop(0, color + '00')
  trail.addColorStop(.8, color + 'b0')
  trail.addColorStop(1, '#ffffff')
  ctx.strokeStyle = trail
  ctx.lineWidth = scale * 1.5
  if (family === 'CP') {
    const spread = index === 5
    const size = index === 3 ? radius * .6 : spread ? radius * 2.4 : radius * 1.45
    strands(ctx, length, phase, size, index + 1, spread ? .5 : index === 4 ? 1 : 2.5)
    for (let i = 0; i < 3 + tier; i++) {
      const u = (i + 1 - (phase * .12 % 1)) / (3 + tier)
      ring(ctx, -length * u, 1.5 * scale, 1.5 * scale)
    }
  } else if (family === 'PL') {
    // Compression narrows the stream. The spread version sheds satellite globules.
    const size = index === 3 ? .54 : index === 4 ? 1.8 : 1
    strands(ctx, length, phase, size * radius, index + 1, .75)
    ctx.fillStyle = color + '85'
    for (let i = 1; i <= 3 + tier; i++) {
      const u = (i - (phase * .13 % 1)) / (3 + tier)
      const d = radius * (1 - u) * Math.min(size, 1.05)
      ctx.beginPath()
      ctx.ellipse(-length * u, Math.sin(i * 4 + phase * .34) * size * radius * u, d * 1.6, d, 0, 0, turn)
      ctx.fill()
    }
  } else if (family === 'BE') {
    ctx.fillStyle = trail
    ctx.fillRect(-length, -radius * .35, length, radius * .7)
    if (antimatter) strands(ctx, length, phase, radius * 1.7, 2, 1.5)
    else for (let i = 1; i < index; i++) {
      ring(ctx, -length * i / index, radius * .48, radius * (1 + .5 * i))
    }
  } else if (gravity) {
    for (let i = 1; i <= 4; i++) ring(ctx, -length * i / 5, radius * .7, radius * (.55 + .42 * i))
  } else {
    strands(ctx, length, phase, radius, 4, 1.5)
    sourceFlare(ctx, radius * 1.7, false, color)
  }
  const r = radius * (family === 'CP' ? 1.45 : 2.5)
  radiance(ctx, r, color)
  if (gravity || antimatter) {
    ctx.globalCompositeOperation = 'source-over'
    ctx.fillStyle = gravity ? '#08061a' : '#320438'
    ctx.beginPath()
    ctx.ellipse(0, 0, radius, radius, 0, 0, turn)
    ctx.fill()
    ctx.strokeStyle = '#fffaff'
    ring(ctx, 0, radius * 1.9, radius * .46, gravity ? -.5 : phase * .23)
  }
}

function railWake(ctx: Pen, length: number, phase: number, scale: number, v?: SpecialVisual) {
  const strength = ctx.globalAlpha
  const color = v?.color ?? '#d9ff42'
  const arcs = v?.family === 'RC' ? 3 + v.index : 1 + (v?.index ?? 2)
  const tail = ctx.createLinearGradient(0, 0, -length, 0)
  tail.addColorStop(0, '#ffffdd')
  tail.addColorStop(.42, color)
  tail.addColorStop(.78, color + '90')
  tail.addColorStop(1, color + '00')
  ctx.strokeStyle = tail
  ctx.lineJoin = 'round'
  ctx.beginPath()
  const steps = Math.max(4, Math.ceil(length / 5))
  for (let i = -arcs; i <= arcs; i++) {
    ctx.moveTo(0, 0)
    const seed = i * 37 + phase * 1.8
    for (let j = 1; j <= steps; j++) {
      const u = j / steps
      const bend = Math.sin(seed + j * .55) * 3 + Math.sin(seed * 7 + j * 23) * 2
      const offset = scale * Math.sqrt(u) * (i * 4 + bend)
      ctx.lineTo(-length * u, offset)
      if (arcs >= 3 && Math.abs(i) === arcs && j === Math.ceil(steps * .4)) {
        ctx.lineTo(-length * .53, offset + i * scale * 2)
        ctx.lineTo(-length * .61, offset + i * scale * 2.2)
        ctx.lineTo(-length * .86, offset + i * scale * 5)
        ctx.moveTo(-length * u, offset)
      }
    }
  }
  ctx.globalAlpha *= .24
  ctx.lineWidth = 8 * scale
  ctx.stroke()
  ctx.globalAlpha = strength
  ctx.lineWidth = 1.15 * scale
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(-length, 0)
  ctx.lineTo(0, 0)
  ctx.lineWidth = (v?.family === 'RC' ? 4 + 2 * v.index : arcs + 1) * scale
  ctx.stroke()
  if (v?.family === 'RC') {
    ctx.lineWidth = 1.5 * scale
    for (let i = 1; i <= 2 * v.index; i++) {
      ring(ctx, -length * i / (2 * v.index + 1), 6 * scale, (15 + 3 * i) * scale, -.16)
    }
  }
}

export function sourceFlare(ctx: Pen, r: number, rail: boolean, color = rail ? '#bcff36' : '#ffca61') {
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 2)
  halo.addColorStop(0, '#fffedd')
  halo.addColorStop(.25, color + (rail ? 'a0' : '77'))
  halo.addColorStop(1, color + '00')
  ctx.fillStyle = halo
  ctx.fillRect(-2 * r, -2 * r, 4 * r, 4 * r)
  ctx.fillStyle = '#ffffee'
  ctx.beginPath()
  for (let i = 0; i < 8; i++) {
    const d = r * (i % 2 ? .24 : 1.35)
    ctx.lineTo(d * Math.cos(i * Math.PI / 4), d * Math.sin(i * Math.PI / 4))
  }
  ctx.fill()
}
