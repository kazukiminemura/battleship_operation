import type { MapObstacle } from '../simulation/types'
import { createIslandSurface } from './island-surface'

self.onmessage = ({ data }: MessageEvent<{ id: number; obstacle: MapObstacle }>) => {
  const surface = createIslandSurface(data.obstacle)
  self.postMessage({ id: data.id, surface }, { transfer: [surface.pixels.buffer] })
}
