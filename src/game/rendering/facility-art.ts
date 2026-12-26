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

/** Concrete ring, rotating shield and barrel on the harbour apron. */
export function drawBattery(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number,
  tilt: number, bearing: number, destroyed: boolean) {
  const radius = facilities.battery.length * Math.SQRT1_2
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  const disc = (r: number, rise: number, color: string) => {
    ctx.beginPath()
    ctx.ellipse(0, -rise, r, r * tilt, 0, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
  }
  disc(radius, 0, '#323738')
  disc(radius, 7, destroyed ? '#615041' : '#c5b89f')
  disc(radius * .82, 7, '#20272b')
  if (!destroyed) {
    disc(radius * .62, 11, '#535c5a')
    disc(radius * .59, 22, '#9ca5a1')
    disc(radius * .31, 23, '#364146')
    ctx.translate(0, -20)
    ctx.rotate(bearing)
    ctx.fillStyle = '#17242b'
    ctx.fillRect(0, -7, radius * 1.65, 14)
    ctx.fillRect(radius * 1.48, -9, 10, 18)
    ctx.fillStyle = '#e9ddc4'
    ctx.fillRect(0, -5, radius * 1.55, 5)
    ctx.fillStyle = '#995035'
    ctx.fillRect(-9, -13, 23, 26)
    ctx.fillStyle = '#efb870'
    ctx.fillRect(-9, -13, 5, 26)
  }
  ctx.restore()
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
