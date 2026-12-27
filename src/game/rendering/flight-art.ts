import { loadSpriteSheet } from './canvas-utils'
import flightUrl from '../../assets/flight/flight.png'

// Same order as scripts/blender/build_flight.py. Each cell is 384 × 192 px.
// Crop to the body length and leave the full fin span above and below its centre.
const sprites = {
  AP: 0, HE: 1, SAP: 2, cruise: 3, rocket: 4, sam: 5, torpedo: 6, bomb: 7, charge: 8, mine: 9, arrow: 10, balloon: 11,
}
type Sprite = keyof typeof sprites

const { image: atlas, ready: flightReady } = loadSpriteSheet(flightUrl)
export { flightReady }

export function drawFlightBody(ctx: CanvasRenderingContext2D, sprite: Sprite, length: number) {
  if (!atlas?.complete || !atlas.naturalWidth) return false
  const index = sprites[sprite]
  const width = sprite === 'mine' ? 174 : sprite === 'charge' ? 288 : 340
  const h = length * 192 / width
  ctx.drawImage(atlas, index % 2 * 384 + (384 - width) / 2, Math.floor(index / 2) * 192, width, 192,
    -length / 2, -h / 2, length, h)
  return true
}
