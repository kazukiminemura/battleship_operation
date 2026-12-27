import * as THREE from 'three'
import { yamatoFittings } from './yamato-fittings'
import { galleryScale } from './yamato-aa'
import { gallerySection } from '../data/yamato-aa'
import { bridgeShape } from '../data/bridge-shape'
import { nationalBridge } from './national-bridge'
import { funnelShape } from '../data/funnel-shape'
import { nationalFunnel } from './national-funnel'
import type { DesignedStructure } from '../data/ship-design-layout'
import type { HistoricalShipProfile } from './historical-ship-profiles'
import { addHistoricalSuperstructure } from './historical-superstructure'
import { deckRise, MOUNT_LENGTH_SCALE, MOUNT_BEAM_SCALE } from './weapon-model'
import { BLENDER_REFERENCE_LENGTH } from './blender-battleship'

type Palette = Record<'hull' | 'metal' | 'dark' | 'armor' | 'glass', THREE.Material>

export function structureOrigin(part: DesignedStructure, length: number, beam: number, height: number, target = new THREE.Vector3()) {
  return target.set(-part.mount.y * length * MOUNT_LENGTH_SCALE, height * .44 + deckRise(part.mount.y, height), part.mount.x * beam * MOUNT_BEAM_SCALE)
}

export const FUNNEL_GALLERY_HEIGHT = .256

export function addDesignedStructures(parent: THREE.Group, parts: readonly DesignedStructure[], profile: HistoricalShipProfile, length: number, beam: number, height: number, materials: Palette): void {
  const scale = length / BLENDER_REFERENCE_LENGTH
  const deckScale = galleryScale(length, beam, profile.kind === 'cruiser')
  for (const part of parts) {
    const group = new THREE.Group()
    group.name = part.name
    group.userData = { designInstanceId: part.instanceId, partId: part.partId, category: part.category, internal: part.internal }
    structureOrigin(part, length, beam, height, group.position)
    group.rotation.y = -part.rotation * Math.PI / 180
    parent.add(group)
    // Internal machinery remains in the design snapshot, below the opaque weather deck.
    if (part.internal) { group.visible = false; continue }
    // Combat derives the actual AA mounts from these meshes.
    const gallery = gallerySection(part.partId, part.factoryGallery)
    if (part.category === 'bridge') {
      const shape = bridgeShape(part.partId)
      // AA galleries have their own fixed mount positions and clearance boxes.
      if (shape) group.add(nationalBridge(part.partId, shape, materials, scale, { part, length, beam }))
      else addHistoricalSuperstructure(group, profile, length, beam, 0, { x: 0, y: 0 }, materials, [], 'bridgeOnly')
      if (gallery === 'bridge') group.add(yamatoFittings('bridge', materials, deckScale))
    } else if (part.category === 'funnel') {
      const shape = funnelShape(part.partId)
      if (!shape) continue
      const funnel = nationalFunnel(part, shape, materials, length, beam)
      if (gallery === 'funnel') {
        funnel.position.y = FUNNEL_GALLERY_HEIGHT * deckScale
        group.add(yamatoFittings('funnel', materials, deckScale))
      }
      group.add(funnel)
    } else {
      const add = (geometry: THREE.BufferGeometry, material: THREE.Material, y: number) => {
        const mesh = new THREE.Mesh(geometry, material)
        mesh.position.y = y; mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh)
      }
      const width = Math.max(0.08, beam * part.footprint.beam * 2 * MOUNT_BEAM_SCALE)
      const depth = Math.max(0.10, length * part.footprint.length * 2 * MOUNT_LENGTH_SCALE)
      add(new THREE.BoxGeometry(depth, 0.10, width), materials.hull, 0.05)
      if (part.partId.includes('radar') || part.partId.includes('aim')) {
        add(new THREE.CylinderGeometry(0.013, 0.018, 0.3, 8), materials.metal, 0.23)
        add(new THREE.BoxGeometry(0.025, 0.12, Math.max(width, 0.22)), materials.dark, 0.39)
      } else {
        add(new THREE.CylinderGeometry(width * 0.30, width * 0.35, 0.12, 12), materials.metal, 0.15)
      }
    }
  }
}
