import { MathUtils, PerspectiveCamera } from 'three'
import { shipContactDimensions } from '../simulation/ship-contact'
import type { ShipEntity } from '../simulation/types'
import { battleViewport } from './battle-viewport'

const pitch = .245
const down = Math.sin(pitch), level = Math.cos(pitch)
const fov = 48
const focalRatio = .5 / Math.tan(MathUtils.degToRad(fov / 2))
const horizonFraction = .5 - focalRatio * down / level

/** The simulated sea is (x, y). Three uses (x, -y, altitude), with +Z up.
 * Project the HUD and intersect pointer rays using the same pinhole as WebGL. */
export class ChaseCamera {
  readonly camera = new PerspectiveCamera(fov, 1, .5, 120000)
  private cx = 0
  private cy = 0
  private focal = 1
  private heading = 0
  private cos = 1
  private sin = 0
  private lastTick = -1
  private length = 1
  private top = 0
  private bottom = 0

  follow(ship: ShipEntity, tick: number, width: number, height: number, zoom: number, reducedMotion = false) {
    const viewport = battleViewport(width, height)
    this.bottom = height - viewport.bottom
    // In portrait the orders and bridge controls cover the first 250px.
    // Keep the horizon and the next waypoint just below them.
    this.top = viewport.stacked
      ? Math.max(viewport.top, Math.min(this.bottom * .5, (258 - this.bottom * horizonFraction) / (1 - horizonFraction)))
      : viewport.top
    const span = Math.max(1, this.bottom - this.top)
    this.cx = width / 2
    this.cy = this.top + span / 2
    this.focal = span * focalRatio

    // Damp only the bearing, in game ticks. Never let a sharp turn put the
    // camera ahead of the ship or spin the long way across the angle seam.
    const elapsed = tick - this.lastTick
    const delta = this.heading - ship.angle
    const lag = this.lastTick < 0 || elapsed < 0 || reducedMotion ? 0
      : Math.atan2(Math.sin(delta), Math.cos(delta)) * Math.exp(-elapsed / 9)
    this.lastTick = tick
    this.heading = ship.angle + MathUtils.clamp(lag, -.26, .26)
    this.cos = Math.cos(this.heading)
    this.sin = Math.sin(this.heading)
    this.length = shipContactDimensions(ship).length

    // Dolly towards the stern, lowering the eye to keep it above the controls.
    const gap = this.length * .58 / zoom ** .7
    const distance = this.length * .5 + gap
    const camera = this.camera
    camera.position.set(ship.pos.x - distance * this.cos, -ship.pos.y + distance * this.sin, gap * .67)
    camera.up.set(0, 0, 1)
    camera.lookAt(camera.position.x + level * this.cos, camera.position.y - level * this.sin, camera.position.z - down)
    camera.setViewOffset(width, span, 0, -this.top, width, height)
    camera.updateMatrixWorld()
  }

  // Offset the same lens for the WebGL scene, overlays and inverse pointer rays.
  // Always start from the viewport centre, including when a paused tick redraws.
  setImpactOffset(x: number, y: number): void {
    const view = this.camera.view
    if (!view || (view.offsetX === -x && view.offsetY === -this.top - y)) return
    this.cx = view.fullWidth / 2 + x
    this.cy = this.top + view.fullHeight / 2 + y
    this.camera.setViewOffset(view.fullWidth, view.fullHeight, -x, -this.top - y, view.width, view.height)
  }

  forwardDistance(x: number, y: number): number {
    const eye = this.camera.position
    return (x - eye.x) * this.cos + (y + eye.y) * this.sin
  }

  scaleAt(x: number, y: number, z = 0): number {
    const depth = this.forwardDistance(x, y) * level + (this.camera.position.z - z) * down
    return this.focal / Math.max(this.length * .3, Math.abs(depth))
  }

  surfaceAt({ x, y }: { x: number; y: number }) {
    const scale = this.scaleAt(x, y)
    return { scale, tiltFactor: Math.min(1, this.camera.position.z * scale / this.focal) }
  }

  get horizon() {
    return this.cy - this.focal * down / level
  }

  seaRowAtDepth(depth: number) {
    return this.horizon + this.focal * this.camera.position.z / (depth * level)
  }

  /** Clip before projection so a ring crossing behind the camera never folds
   * over the sky. The water directly below the eye is already off screen. */
  seaPolygon(points: readonly { x: number; y: number }[]): [number, number][] {
    const result: [number, number][] = []
    let a = points.at(-1)
    if (!a) return result
    let da = this.forwardDistance(a.x, a.y)
    for (const b of points) {
      const db = this.forwardDistance(b.x, b.y)
      if ((da >= 0) !== (db >= 0)) {
        const t = da / (da - db)
        result.push(this.project(a.x + t * (b.x - a.x), a.y + t * (b.y - a.y)))
      }
      if (db >= 0) result.push(this.project(b.x, b.y))
      a = b
      da = db
    }
    return result
  }

  ring(center: { x: number; y: number }, radius: number) {
    return this.seaPolygon(Array.from({ length: 96 }, (_, i) => {
      const angle = i * Math.PI / 48
      return { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) }
    }))
  }

  project(x: number, y: number, z = 0): [number, number] {
    const eye = this.camera.position
    const dx = x - eye.x, dy = y + eye.y
    const along = dx * this.cos + dy * this.sin
    const right = dy * this.cos - dx * this.sin
    const drop = eye.z - z
    const depth = along * level + drop * down
    // A point behind the eye still needs a finite, rearward HUD bearing.
    if (depth <= 0) return [this.cx + this.focal * right / Math.max(-along, 1), this.bottom + this.focal]
    const scale = this.focal / depth
    return [this.cx + right * scale, this.cy + (drop * level - along * down) * scale]
  }

  canAimAt(x: number, y: number): boolean {
    return x >= 0 && x <= (this.camera.view?.fullWidth ?? 0) && y >= this.top && y <= this.bottom &&
      down + (y - this.cy) / this.focal * level > this.camera.position.z / this.camera.far
  }

  unproject(x: number, y: number): [number, number] {
    const eye = this.camera.position
    const v = (y - this.cy) / this.focal
    // The chart footprint extends to the far plane for corners above the horizon.
    const depth = eye.z / Math.max(eye.z / this.camera.far, down + v * level)
    const along = depth * (level - v * down), right = depth * (x - this.cx) / this.focal
    return [eye.x + along * this.cos - right * this.sin, -eye.y + along * this.sin + right * this.cos]
  }
}
