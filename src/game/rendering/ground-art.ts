import { loadSpriteSheet } from './canvas-utils'
import groundUrl from '../../assets/ground/ground.png'

const { image: sheet, ready: groundReady } = loadSpriteSheet(groundUrl)
export { groundReady }

// The atlas projects the point of impact at (128, 110) within each tile.
export function drawGroundDebris(
  ctx: CanvasRenderingContext2D, diameter: number, t: number, seed: number,
) {
  if (t < 0 || t >= 1 || diameter < 6) return
  ctx.save()
  const r = diameter * (.12 + .19 * Math.min(1, t * 6))
  ctx.globalAlpha *= Math.min(1, (1 - t) * 2.4)
  ctx.beginPath()
  ctx.ellipse(0, 0, r, r * .47, 0, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(29,16,9,.62)'
  ctx.fill()
  if (sheet?.complete && sheet.naturalWidth) {
    const frame = Math.floor(t * 24)
    const scale = diameter * 1.88 / 256
    ctx.scale(Math.sin(seed) < 0 ? -scale : scale, scale)
    ctx.drawImage(sheet, frame % 4 * 256, Math.floor(frame / 4) * 160, 256, 160, -128, -110, 256, 160)
  }
  ctx.restore()
}
