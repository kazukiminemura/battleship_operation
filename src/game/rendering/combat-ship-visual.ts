import { specialistClasses } from '../data/enemy-classes'
import type { createSearchlights } from './searchlights'
import { fitSuperstructure } from './superweapon-model'
import { tacticalShip } from './tactical-ship'
import { prepareGunPitch } from './gun-pitch'
import * as THREE from 'three'
import type { ShipEntity } from '../simulation/types'
import { combatModelScale } from '../data/ship-dimensions'
import { shipContactDimensions } from '../simulation/ship-contact'
import { buildShip } from './three-ship-designer-renderer'
import { combatShipPreviewConfig } from './combat-ship-config'

export interface ShipVisual {
  searchlights?: ReturnType<typeof createSearchlights>
  rotor?: THREE.Object3D
  model: THREE.Object3D
  group: THREE.Group
  gallery: Array<{ axis: THREE.Object3D; pitch: THREE.Object3D; home: number }>
  weaponMounts: THREE.Group[]
  templateId: string
  scale: number
  compact: boolean
  shadow: THREE.Mesh
  team: string
  designKey: string
}

export function shipDesignKey(ship: ShipEntity): string {
  return JSON.stringify([ship.superweapon, ship.refits, ship.armorBonus, ship.towerMount, ship.designLayout,
    ship.weapons.map(weapon => [weapon.id, weapon.instanceId, weapon.mount, weapon.mounts, weapon.barrels])])
}

// Only stock hulls share templates. Custom layouts stay fully detailed.
const tacticalTemplates = new Map<string, THREE.Group>()
const shadowGeometry = ellipseShapeGeometry(1, 1, 20)
const shadowMaterial = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .30, depthWrite: false })

export function createShipVisual(ship: ShipEntity, scale: number, designKey = shipDesignKey(ship), compact = false): ShipVisual {
  const group = new THREE.Group()
  const { length, beam } = shipContactDimensions(ship)
  let designerShip: THREE.Group
  if (compact) {
    const key = ship.templateId + designKey
    let template = tacticalTemplates.get(key)
    if (!template) {
      template = tacticalShip(buildShip(combatShipPreviewConfig(ship)))
      tacticalTemplates.set(key, template)
    }
    designerShip = template.clone()
  } else {
    designerShip = buildShip(combatShipPreviewConfig(ship))
  }
  const weaponMounts = collectWeaponMounts(designerShip)
  if (!compact) weaponMounts.forEach(prepareGunPitch)
  if (ship.superweapon) fitSuperstructure(designerShip, ship.superweapon)
  const designerScale = scale * combatModelScale(ship.templateId)
  designerShip.rotation.x = Math.PI / 2
  // Rotation about X maps deck +Z to -Y. Keep starboard on world +Y at heading zero.
  designerShip.scale.set(designerScale, designerScale, -designerScale)
  // The model origin is its waterline centre. Local Z also moves it on screen.
  designerShip.position.set(0, 0, 0)
  group.add(designerShip)

  const shadow = new THREE.Mesh(shadowGeometry, shadowMaterial)
  shadow.scale.set(length * scale * .58, beam * scale * .72, 1)
  shadow.position.set(-length * scale * 0.02, 5, -5)
  group.add(shadow)

  const gallery = designerShip.getObjectsByProperty('name', 'aa-yaw').map(axis => ({
    axis, pitch: axis.getObjectByName('aa-pitch')!, home: axis.rotation.y,
  }))
  const rotor = designerShip.getObjectByName('drill-rotor')
  return { group, shadow, compact, gallery, rotor, model: designerShip, weaponMounts, templateId: ship.templateId, scale, team: ship.team, designKey }
}

const compactSpecialists = new Set(specialistClasses.map(entry => entry.templateId))

export function useTacticalModel(ship: ShipEntity, scale: number, allowCompact = false) {
  if (!allowCompact || ship.designLayout || ship.towerMount) return false
  const pixels = shipContactDimensions(ship).length * scale
  if (ship.team === 'player') return pixels < 285
  return (compactSpecialists.has(ship.templateId) || ship.templateId === 'hull.enemy.destroyer.basic' || ship.templateId === 'hull.cruiser.basic') && pixels < 220
}

export function rescaleShipVisual(visual: ShipVisual, scale: number) {
  const ratio = scale / visual.scale
  visual.model.scale.multiplyScalar(ratio)
  visual.shadow.scale.multiplyScalar(ratio)
  visual.shadow.position.x *= ratio
  visual.scale = scale
}

function collectWeaponMounts(root: THREE.Object3D): THREE.Group[] {
  const mounts: THREE.Group[] = []
  root.traverse(child => {
    if (child instanceof THREE.Group && child.userData.weaponId) mounts.push(child)
  })
  return mounts
}

function ellipseShapeGeometry(rx: number, ry: number, steps: number): THREE.ShapeGeometry {
  const path = new THREE.Shape()
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2
    const x = Math.cos(a) * rx
    const y = Math.sin(a) * ry
    if (i === 0) path.moveTo(x, y)
    else path.lineTo(x, y)
  }
  path.closePath()
  return new THREE.ShapeGeometry(path)
}

