import { worldUnitsPerMetre } from '../data/ship-dimensions'
import hangar from '../../assets/facilities/hangar.png'
import command from '../../assets/facilities/command.png'
import depot from '../../assets/facilities/depot.png'
import radar from '../../assets/facilities/radar.png'
import tower from '../../assets/facilities/tower.png'

const sources = { hangar, command, depot, radar, tower }
type Facility = keyof typeof sources
const sprites = new Map<Facility, HTMLImageElement>()

// The orthographic bake spans frame / sqrt(2) Blender units horizontally.
// The map projects a diagonal metre to sqrt(2) * iso.scale, cancelling that divisor.
const metre = worldUnitsPerMetre('battleship')
function dimensions(frame: number, metresPerUnit: number, slabX: number, slabY: number, roof: number, top = roof) {
  const unit = metre * metresPerUnit
  return {
    width: frame * unit, length: slabX * unit, depth: slabY * unit,
    roof: roof * unit, top: top * unit,
  }
}

// Frame, slab and height values are from scripts/blender/build_facilities.py.
export const facilities = {
  hangar: dimensions(138, .375, 76, 56, 36),
  tower: dimensions(82, .25, 38, 36, 69, 88),
  command: dimensions(220, .25, 117, 94, 70, 97),
  depot: dimensions(226, .3, 123, 95, 43),
  radar: dimensions(124, .25, 54, 48, 26, 138),
} satisfies Record<Facility, ReturnType<typeof dimensions>>

export function buildingSite(templateId: string) {
  if (templateId.includes('airfield')) return 'airfield'
  if (templateId.includes('radar')) return 'radar'
  if (templateId.includes('depot')) return 'depot'
  return 'command'
}

/** Ground-centred Cycles sprites. The canvas fallback remains available while decoding. */
export function drawFacility(
  ctx: CanvasRenderingContext2D, kind: Facility, x: number, y: number,
  scale: number, destroyed: boolean,
): boolean {
  if (typeof Image === 'undefined') return false
  let sprite = sprites.get(kind)
  if (!sprite) {
    sprite = new Image()
    sprite.src = sources[kind]
    sprites.set(kind, sprite)
  }
  if (!sprite.complete || !sprite.naturalWidth) return false
  const width = facilities[kind].width * scale
  const height = width * sprite.naturalHeight / sprite.naturalWidth
  const anchor = kind === 'tower' || kind === 'radar' ? .8 : .7
  ctx.save()
  // A soft contact shadow anchors the rendered sprite to the concrete apron.
  ctx.save()
  ctx.translate(x + width * .11, y + width * .025)
  ctx.scale(1, .46)
  const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, width * .66)
  shade.addColorStop(0, 'rgba(12,21,27,.80)')
  shade.addColorStop(.62, 'rgba(12,21,27,.41)')
  shade.addColorStop(1, 'rgba(12,21,27,0)')
  ctx.fillStyle = shade
  ctx.fillRect(-width, -width, width * 2, width * 2)
  ctx.restore()
  if (destroyed) ctx.filter = 'grayscale(1) brightness(.42)'
  ctx.drawImage(sprite, x - width / 2, y - height * anchor, width, height)
  ctx.restore()
  return true
}
