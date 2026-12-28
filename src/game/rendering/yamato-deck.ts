import * as THREE from 'three'
import { bridgeShape } from '../data/bridge-shape'
import { funnelShape } from '../data/funnel-shape'
import { bridgeDeckScale } from './national-bridge'
import { galleryScale } from './yamato-aa'
import { gallerySection } from '../data/yamato-aa'
import type { DesignedStructure, DesignedWeapon } from '../data/ship-design-layout'
import { BLENDER_REFERENCE_LENGTH } from './blender-battleship'
import { addDesignedStructures, structureOrigin, FUNNEL_GALLERY_HEIGHT } from './designed-structures'
import { MATERIALS, addWeapon, MOUNT_LENGTH_SCALE, MOUNT_BEAM_SCALE, type shipFrame } from './weapon-model'

type Frame = ReturnType<typeof shipFrame>
const sternReach = new Map<string, number>()

export const aircraftDeckStart = 4.85 / BLENDER_REFERENCE_LENGTH

// Hide aircraft on legacy designs where existing hardware overlaps the deck.
export function hasAircraftStations(frame: Frame, weapons: DesignedWeapon[], structures: DesignedStructure[]) {
  if (frame.shape !== 'battleship') return false
  const edge = -aircraftDeckStart * frame.l
  return [...structures, ...weapons].every(w => {
    if (w.mount.y < .4 || ('internal' in w && w.internal)) return true
    const key = 'partId' in w
      ? [frame.l, w.partId, w.factoryGallery, w.rotation, w.footprint.length, w.footprint.beam].join('/')
      : [frame.l, w.id, w.rotation ?? 'aft', w.barrels, w.designDimensions?.length, w.designDimensions?.beam].join('/')
    let reach = sternReach.get(key)
    if (reach === undefined) {
      const root = new THREE.Group()
      if ('partId' in w) addDesignedStructures(root, [w], frame.profile, frame.l, frame.w, frame.h, MATERIALS)
      else addWeapon(root, { ...w, selected: false }, frame, undefined, true)
      root.updateMatrixWorld(true)
      reach = new THREE.Box3().setFromObject(root, true).min.x + w.mount.y * MOUNT_LENGTH_SCALE * frame.l
      sternReach.set(key, reach)
    }
    return reach - w.mount.y * MOUNT_LENGTH_SCALE * frame.l > edge
  })
}

// WebGL draws a one-pixel line. Reduce coverage for subpixel aerials.
const stays = new THREE.LineBasicMaterial({ color: 0x495860, transparent: true, opacity: .55 })
export function signalRigging(frame: Frame, structures: readonly DesignedStructure[]) {
  const { l, h, w } = frame
  const scale = l / BLENDER_REFERENCE_LENGTH
  const masts: { top: THREE.Vector3; yard: (side: number) => THREE.Vector3 }[] = []
  const stacks: THREE.Box3[] = []
  const points: THREE.Vector3[] = []
  const segment = new THREE.Box3()
  for (const part of structures) {
    if (part.internal || (part.category !== 'bridge' && part.category !== 'funnel')) continue
    const transform = new THREE.Matrix4().makeRotationY(-part.rotation * Math.PI / 180)
      .setPosition(structureOrigin(part, l, w, h))
    const pin = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z).applyMatrix4(transform)
    if (part.category === 'bridge') {
      const shape = bridgeShape(part.partId)
      if (!shape) continue
      const size = bridgeDeckScale(shape, scale, { part, length: l, beam: w })
      const x = shape.mastX * size.x
      masts.push({
        top: pin(x, size.y),
        yard: side => pin(x, .835 * size.y, side * shape.yardWidth * .46 * size.z),
      })
    } else {
      const shape = funnelShape(part.partId)
      if (!shape) continue
      const gallery = gallerySection(part.partId, part.factoryGallery) === 'funnel'
      const x = l * MOUNT_LENGTH_SCALE * part.footprint.length
      const z = w * MOUNT_BEAM_SCALE * part.footprint.beam
      const height = x * 2 * shape.height * 1.04 + (gallery ? FUNNEL_GALLERY_HEIGHT * galleryScale(l, w, frame.profile.kind === 'cruiser') : 0)
      stacks.push(new THREE.Box3().setFromPoints([pin(-x, 0, -z), pin(x, height, z)]))
    }
  }
  if (masts.length) {
    masts.sort((a, b) => b.top.x - a.top.x)
    const bow = new THREE.Vector3(.488 * l, .325 * scale + h * .58, 0)
    const stern = new THREE.Vector3(-.485 * l, .35 * scale + h * .44, 0)
    points.push(new THREE.Vector3(bow.x, h * .54, 0), bow, new THREE.Vector3(stern.x, h * .44, 0), stern)
    span(bow, masts[0]!.top)
    for (let i = 1; i < masts.length; i++) {
      const a = masts[i - 1]!, b = masts[i]!
      span(a.top, b.top)
      for (const side of [-1, 1]) span(a.yard(side), b.yard(side))
    }
    span(masts.at(-1)!.top, stern)
  }

  // Sample a shallow catenary. Omit a whole run if a tall uptake would
  // interrupt it, rather than leaving loose ends on either side of the stack.
  function span(a: THREE.Vector3, b: THREE.Vector3) {
    const start = points.length
    const sag = a.distanceTo(b) * .022
    let prev = a
    for (let i = 1; i <= 8; i++) {
      const t = i / 8
      const next = a.clone().lerp(b, t)
      next.y -= 4 * sag * t * (1 - t)
      segment.set(prev, prev).expandByPoint(next)
      for (const stack of stacks) {
        if (!stack.intersectsBox(segment)) continue
        points.length = start
        return
      }
      points.push(prev, next)
      prev = next
    }
  }
  const lines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), stays)
  lines.name = 'signal-rigging'
  return lines
}
