import { loadSpriteSheet } from './canvas-utils'
import sheetUrl from '../../assets/impact/impact.png'
import { visualTrace } from './attack-style'
import { WAVE_CANNON_ID } from '../data/extended-weapons'

const { image: sheet, ready: impactReady } = loadSpriteSheet(sheetUrl)
export { impactReady }

// Atlas columns match scripts/blender/build_impact.py. The waterline stays fixed as debris rises.
export const layers = {
  shell: { column: 0, color: '#ff7922', edge: '#f73309', spread: 1.66 },
  water: { column: 1, color: '#8af4ff', edge: '#178fce', spread: 2.25 },
  beam: { column: 2, color: '#ff558e', edge: '#ff003c', spread: 1.52 },
  rail: { column: 3, color: '#63ecff', edge: '#244aff', spread: 1.52 },
  fuel: { column: 4, color: '#ffad23', edge: '#e81e07', spread: 1.64 },
} as const

export function impactLayer(id = '') {
  if (id === WAVE_CANNON_ID) return layers.rail
  const trace = visualTrace(id)
  if (trace) return layers[trace]
  if (id.includes('torpedo') || id.includes('.asw.') || id.endsWith('.water') || id.endsWith('.foam')) return layers.water
  if (id.includes('missile') || id.includes('.sam.') || id.endsWith('.bomb') || id.endsWith('.flame')) return layers.fuel
  return layers.shell
}

type Layer = ReturnType<typeof impactLayer>

export function drawImpactCrown(
  ctx: CanvasRenderingContext2D, layer: Layer, diameter: number, t: number, seed: number,
) {
  if (diameter < 8 || t >= .65) return
  const water = layer === layers.water
  const energy = layer === layers.beam || layer === layers.rail
  const frame = Math.floor(16 * t / .65)
  ctx.save()
  if (sheet?.complete && sheet.naturalWidth) {
    ctx.save()
    if (seed % 2) ctx.scale(-1, 1)
    ctx.rotate(.095 * Math.sin(seed))
    const w = Math.max(26, diameter * layer.spread)
    const h = w * (water ? .54 : 2 / 3)
    ctx.globalAlpha = Math.min(1, (.65 - t) * 5)
    ctx.drawImage(sheet, layer.column * 192, frame * 128, 192, 128, -w / 2, -.72 * h, w, h)
    ctx.restore()
  }
  if (t < .36) {
    // A short corona burns through the centre before the Cycles smoke takes over.
    const size = Math.max(6, diameter * (energy ? .28 : .19))
    const y = -diameter * (.065 + t * .18)
    const glow = ctx.createRadialGradient(0, y, 0, 0, y, size)
    glow.addColorStop(0, '#ffffff')
    glow.addColorStop(.23, energy || water ? '#efffff' : '#fff6be')
    glow.addColorStop(.48, layer.color + 'cc')
    glow.addColorStop(.78, layer.edge + '90')
    glow.addColorStop(1, layer.edge + '00')
    ctx.globalAlpha = Math.min(1, (.36 - t) * 4.8)
    ctx.fillStyle = glow
    ctx.fillRect(-size, y - size, size * 2, size * 2)
    // Ordinary rounds already carry a damage ring. Reserve the pronounced pulse for energy weapons.
    if (diameter >= 20 && (energy || t < .23)) {
      const radius = diameter * (.16 + .48 * Math.sqrt(t / .36))
      ctx.globalAlpha *= energy ? .72 : .68 * (1 - t / .23)
      ctx.strokeStyle = layer.color
      ctx.lineWidth = Math.max(.85, diameter * .024 * (1 - t / .36))
      ctx.beginPath()
      ctx.ellipse(0, 0, radius, radius * (water ? .32 : .48), 0, 0, 2 * Math.PI)
      ctx.stroke()
    }
  }
  ctx.restore()
}
