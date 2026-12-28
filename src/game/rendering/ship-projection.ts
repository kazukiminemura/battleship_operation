import { shipContactDimensions } from '../simulation/ship-contact'
import * as THREE from 'three'
import type { ChaseCamera } from './chase-camera'
import { WORLD_SIZE } from '../simulation/movement'
import type { ShipEntity } from '../simulation/types'

export type WorldToScreen = (x: number, y: number) => [number, number]

/** A true waterline transform for a perspective view. Ship space is
 * (forward, starboard, up), while the world scene has north along +Y. */
export function setShipWorldPose(group: THREE.Group, ship: Pick<ShipEntity, 'pos' | 'angle' | 'damageControl'>) {
  const c = Math.cos(ship.angle), s = Math.sin(ship.angle)
  group.matrixAutoUpdate = false
  group.position.set(ship.pos.x, -ship.pos.y, 0)
  group.matrix.set(
    c, -s, 0, group.position.x,
    -s, -c, 0, group.position.y,
    0, 0, 1, 0,
    0, 0, 0, 1,
  )
  if ((ship.damageControl?.flood ?? 0) > 0) group.matrix.multiply(new THREE.Matrix4().makeRotationX(0.16))
  group.matrixWorldNeedsUpdate = true
}

/** Local +X is the bow. Canvas Y points down; Three.js Y points up.
 * Derive both ground axes from the supplied world projection so hulls, movement
 * and waterline attachments share one coordinate conversion.
 */
export function setShipScreenPose(
  group: THREE.Group,
  ship: Pick<ShipEntity, 'pos' | 'angle' | 'damageControl'>,
  w2s: WorldToScreen,
  scale: number,
  width: number,
  height: number,
): void {
  const { x, y } = ship.pos
  const cos = Math.cos(ship.angle), sin = Math.sin(ship.angle)
  const [sx, sy] = w2s(x, y)
  const forward = w2s(x + cos, y + sin)
  const across = w2s(x - sin, y + cos)
  const depth = Math.max(-30, Math.min(30, (y / WORLD_SIZE) * 60 - 30))
  group.position.set(sx - width / 2, height / 2 - sy, depth)
  group.matrixAutoUpdate = false
  group.matrix.makeBasis(
    new THREE.Vector3((forward[0] - sx) / scale, -(forward[1] - sy) / scale, 0),
    new THREE.Vector3((across[0] - sx) / scale, -(across[1] - sy) / scale, 0),
    new THREE.Vector3(0, 1, 1),
  )
  // Heel around the local bow-to-stern axis, without affecting hit tests.
  if ((ship.damageControl?.flood ?? 0) > 0) group.matrix.multiply(new THREE.Matrix4().makeRotationX(0.16))
  group.matrix.setPosition(group.position)
  group.matrixWorldNeedsUpdate = true
}

// Apply in ship-local coordinates after setShipScreenPose resets the basis.
// Local vertical changes screen height and depth together at the waterline.
export function sinkShipPose(group: THREE.Group, length: number, seaDepth: number, progress: number) {
  group.matrix.elements[14] = seaDepth
  const drop = length * (.032 * progress + .22 * progress ** 3.2)
  group.matrix.multiply(new THREE.Matrix4().makeTranslation(0, 0, -drop))
  group.matrix.multiply(new THREE.Matrix4().makeRotationY(-.4 * (.15 * progress + .85 * progress ** 1.65)))
  group.matrix.multiply(new THREE.Matrix4().makeRotationX(.31 * progress))
}

// Include bow, mast, contact label and a margin for the stern wash. This only
// filters world rendering, never detection, minimap or combat simulation.
export function shipInViewport(ship: ShipEntity, [x, y]: [number, number], scale: number, width: number, height: number) {
  const margin = shipContactDimensions(ship).length * scale + 72
  return x >= -margin && x <= width + margin && y >= -margin && y <= height + margin
}

/** An end-on ship takes fewer pixels than a broadside at the same distance.
 * Keep at least two thirds of the nominal length for the bridge and guns. */
export function chaseHullScale(camera: ChaseCamera, ship: ShipEntity, scale: number): number {
  const { x, y } = ship.pos
  const { length } = shipContactDimensions(ship)
  if (length * scale >= 330) return scale
  const dx = Math.cos(ship.angle) * length * .5, dy = Math.sin(ship.angle) * length * .5
  const [bx, by] = camera.project(x + dx, y + dy)
  const [sx, sy] = camera.project(x - dx, y - dy)
  return Math.min(scale, Math.max(scale * 2 / 3, Math.hypot(bx - sx, by - sy) / length))
}
