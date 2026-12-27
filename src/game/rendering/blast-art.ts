import { loadSpriteSheet } from './canvas-utils'
import blastUrl from '../../assets/blast/blast.png'

const columns = 6, rows = 4
const { image: sheet, ready: blastReady } = loadSpriteSheet(blastUrl)
export { blastReady }

/** Draw one Cycles frame at a time. Apply the rise in screen space before rotating the plume. */
export function drawBlast(
  ctx: CanvasRenderingContext2D, x: number, y: number, diameter: number, progress: number, seed: number,
): boolean {
  if (!sheet?.complete || !sheet.naturalWidth) return false
  if (diameter <= 0 || progress >= 1) return true
  const t = Math.max(0, progress)
  const frame = Math.floor(t * columns * rows)
  const size = sheet.naturalWidth / columns
  const radius = diameter / 2
  ctx.save()
  ctx.translate(x, y - diameter * t * t * .35)
  ctx.rotate(Math.sin(seed * 5.41) * .48)
  if (Math.sin(seed * 17.51) < 0) ctx.scale(-1, 1)
  ctx.globalAlpha *= 1 - t ** 3
  ctx.drawImage(sheet, frame % columns * size, Math.floor(frame / columns) * size,
    size, size, -radius, -radius, diameter, diameter)
  ctx.restore()
  return true
}
