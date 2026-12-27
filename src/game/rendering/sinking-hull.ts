import { loadSpriteSheet } from './canvas-utils'
import sinkingUrl from '../../assets/sinking/sinking.png'

const { image: sheet, ready: sinkingReady } = loadSpriteSheet(sinkingUrl)
export { sinkingReady }

// The intact ship spans 288 px at the gallery camera angle. The fixed centre of
// the waterline stays at (160, 96) while the stern slips below the surface.
export function drawSinkingHull(
  ctx: CanvasRenderingContext2D, x: number, y: number, lengthPx: number, progress: number,
) {
  if (!sheet?.complete || !sheet.naturalWidth || progress < 0 || progress >= 1) return false
  const frame = Math.floor(progress * 32)
  const scale = lengthPx / 288
  ctx.drawImage(sheet, frame % 4 * 320, Math.floor(frame / 4) * 160, 320, 160,
    x - 160 * scale, y - 96 * scale, 320 * scale, 160 * scale)
  return true
}
