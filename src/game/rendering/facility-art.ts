import { facilities } from '../data/facilities'
export { buildingSite, facilities } from '../data/facilities'
import hangar from '../../assets/facilities/hangar.png'
import command from '../../assets/facilities/command.png'
import depot from '../../assets/facilities/depot.png'
import radar from '../../assets/facilities/radar.png'
import tower from '../../assets/facilities/tower.png'

const sources = { hangar, command, depot, radar, tower }
type Facility = keyof typeof sources
const sprites = new Map<Facility, HTMLImageElement>()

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
