import { drawSurfaceFoam, drawWaterImpact } from './water-impact'
import { drawImpactCrown, layers } from './impact-art'
import { drawBlast } from './blast-art'

// The last kill must reach the waterline before the sortie fades at tick 68.
export const sinkingTicks = 64
export const wreckTicks = 105

// dx,dy span the projected stern-to-bow axis. Heat rises vertically even on a turn.
export function drawSinking(
  ctx: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number,
  size: number, age: number, seed: number,
) {
  if (age < 0 || age >= wreckTicks) return
  const margin = Math.hypot(dx, dy) + size * 1.5
  if (x < -margin || y < -margin || x > ctx.canvas.width + margin || y > ctx.canvas.height + margin) return
  // The stern goes under first. The bow throws up a final sheet of spray.
  for (const [along, start, radius] of [[-.36, 12, .23], [-.1, 30, .17], [.31, 48, .24]] as const) {
    const t = (age - start) / 48
    if (t < 0 || t >= 1) continue
    drawWaterImpact(ctx, x + dx * along, y + dy * along, size * radius, t, seed + start, 'fan')
  }
  if (age >= 42) drawSurfaceFoam(ctx, x, y, size * .68, (age - 42) / (wreckTicks - 42), seed)
  for (const [i, along] of [0, -.26, .24].entries()) {
    const t = (age - i * 9) / 80
    if (t < 0 || t >= 1) continue
    const diameter = size * (i === 0 ? 1 : .73)
    ctx.save()
    ctx.translate(x + dx * along, y + dy * along)
    if (t < .31) {
      const r = diameter * (.12 + .64 * Math.sqrt(t))
      ctx.save()
      ctx.scale(1.35, .48)
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = 1 - t / .31
      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
      glow.addColorStop(0, '#ffffe0')
      glow.addColorStop(.53, '#ff8c2c')
      glow.addColorStop(1, '#ff400000')
      ctx.fillStyle = glow
      ctx.fillRect(-r, -r, r * 2, r * 2)
      ctx.restore()
    }
    if (!drawBlast(ctx, diameter * t * .14, -diameter * (.09 + t * .34), diameter, t, seed + i)) {
      ctx.fillStyle = t < .35 ? '#ffb741' : 'rgba(48,38,36,.45)'
      ctx.beginPath()
      ctx.arc(0, -t * diameter * .45, diameter * .23, 0, 2 * Math.PI)
      ctx.fill()
    }
    drawImpactCrown(ctx, i ? layers.shell : layers.fuel, diameter, t, seed + i)
    ctx.restore()
  }
}
