import * as THREE from 'three'
import { bridgeShape } from '../data/bridge-shape'
import { bridgeDeckScale } from './national-bridge'
import { gallerySection } from '../data/yamato-aa'
import type { DesignedStructure, DesignedWeapon } from '../data/ship-design-layout'
import { BLENDER_REFERENCE_LENGTH } from './blender-battleship'
import { addDesignedStructures } from './designed-structures'
import { MATERIALS, addWeapon, deckRise, MOUNT_LENGTH_SCALE, MOUNT_BEAM_SCALE, type shipFrame } from './weapon-model'

type Frame = ReturnType<typeof shipFrame>
const sternReach = new Map<string, number>()

// The aft aircraft stations are removable fittings. A custom weapon or
// deckhouse takes priority over them, including any overhanging gun tubes.
export function hasAircraftStations(frame: Frame, weapons: DesignedWeapon[], structures: DesignedStructure[]) {
  if (frame.shape !== 'battleship') return false
  const edge = -4.85 * frame.l / BLENDER_REFERENCE_LENGTH
  return [...structures, ...weapons].every(w => {
    if (w.mount.y < .4 || ('internal' in w && w.internal)) return true
    const key = 'partId' in w
      ? [frame.l, w.partId, w.rotation, w.footprint.length, w.footprint.beam].join('/')
      : [frame.l, w.id, w.rotation ?? 'aft', w.barrels, w.designDimensions?.length, w.designDimensions?.beam].join('/')
    let reach = sternReach.get(key)
    if (reach === undefined) {
      const root = new THREE.Group()
      if ('partId' in w) addDesignedStructures(root, [w], frame.profile, frame.l, frame.w, frame.h, MATERIALS)
      else addWeapon(root, { ...w, selected: false }, frame)
      root.updateMatrixWorld(true)
      reach = new THREE.Box3().setFromObject(root, true).min.x + w.mount.y * MOUNT_LENGTH_SCALE * frame.l
      sternReach.set(key, reach)
    }
    return reach - w.mount.y * MOUNT_LENGTH_SCALE * frame.l > edge
  })
}

const stays = new THREE.LineBasicMaterial({ color: 0x303b41, transparent: true, opacity: .8 })
export function signalRigging(frame: Frame, structures: DesignedStructure[]) {
  const { l, h, w } = frame
  const scale = l / BLENDER_REFERENCE_LENGTH
  const bridge = structures.find(s => s.partId === 'part.bridge.bb')
  const stack = structures.find(s => gallerySection(s.partId) === 'funnel')
  const points: THREE.Vector3[] = []
  function span(a: THREE.Vector3, b: THREE.Vector3, sag = 0) {
    const mid = a.clone().lerp(b, .5)
    mid.y -= sag * scale
    points.push(a, mid, mid, b)
  }
  function pin(part: DesignedStructure, x: number, y: number, z = 0) {
    const angle = part.rotation * Math.PI / 180
    return new THREE.Vector3(
      -part.mount.y * l * MOUNT_LENGTH_SCALE + (x * Math.cos(angle) - z * Math.sin(angle)) * scale,
      h * .44 + deckRise(part.mount.y, h) + y * scale,
      part.mount.x * w * MOUNT_BEAM_SCALE + (x * Math.sin(angle) + z * Math.cos(angle)) * scale)
  }
  const bow = new THREE.Vector3(.488 * l, .325 * scale + h * .58, 0)
  const stern = new THREE.Vector3(-.485 * l, .35 * scale + h * .44, 0)
  span(new THREE.Vector3(bow.x, h * .54, 0), bow)
  span(new THREE.Vector3(stern.x, h * .44, 0), stern)
  if (bridge) {
    const shape = bridgeShape(bridge.partId)!
    const size = bridgeDeckScale(shape, scale, { part: bridge, length: l, beam: w }).divideScalar(scale)
    const mast = (y: number, z = 0) => pin(bridge, shape.mastX * size.x, y * size.y, z * size.z)
    span(mast(.93), bow, .12)
    span(mast(.93), pin(bridge, .4, .34))
    if (stack) {
      for (const side of [-1, 1]) {
        span(pin(stack, -.63, 1.27, side * .46), mast(.835, side * shape.yardWidth * .3), .04)
        span(pin(stack, -.63, 1.27, side * .46), pin(stack, -.18, .32, side * .31))
      }
      span(pin(stack, -.63, 1.51), mast(.975), .045)
    }
  }
  if (stack) span(stern, pin(stack, -.63, 1.51), .12)
  const lines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), stays)
  lines.name = 'signal-rigging'
  return lines
}
