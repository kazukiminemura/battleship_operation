import { isCoastalVessel } from './coastal-vessels'
import { TEST_SHIP_ID } from '../data/debug-batteries'
import { specialistClasses } from '../data/enemy-classes'
import type { createSearchlights } from './searchlights'
import { fitSuperstructure } from './superweapon-model'
import { batchDeckFittings } from './mount-parts'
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
  syncBatteries?: () => void
  model: THREE.Object3D
  group: THREE.Group
  gallery: Array<{ axis: THREE.Object3D; pitch: THREE.Object3D; home: number }>
  weaponMounts: THREE.Group[]
  templateId: string
  scale: number
  compact: boolean
  distant: boolean
  simpleWake: boolean
  shadow: THREE.Mesh
  team: string
  design: ShipEntity
  designKey: string
}

// Combat snapshots replace cooldowns and ammo far more often than mounts.
export function shipDesignKey(ship: ShipEntity, previous?: ShipVisual): string {
  if (previous) {
    const old = previous.design
    if (old.superweapon === ship.superweapon && old.superweaponScale === ship.superweaponScale &&
        old.refits === ship.refits && old.armorBonus === ship.armorBonus && old.towerMount === ship.towerMount &&
        old.designLayout === ship.designLayout && old.weapons.length === ship.weapons.length &&
        ship.weapons.every((w, i) => {
          const before = old.weapons[i]!
          return w.id === before.id && w.instanceId === before.instanceId && w.mount === before.mount &&
            w.mounts === before.mounts && w.barrels === before.barrels
        })) return previous.designKey
  }
  return JSON.stringify([ship.superweapon, ship.superweaponScale, ship.refits, ship.armorBonus, ship.towerMount, ship.designLayout,
    ship.weapons.map(weapon => [weapon.id, weapon.instanceId, weapon.mount, weapon.mounts, weapon.barrels])])
}

// Only stock hulls share templates. Custom layouts stay fully detailed.
const stockModels = new Map<string, THREE.Group>()
const tacticalTemplates = new Map<string, THREE.Group>()
const shadowGeometry = ellipseShapeGeometry(1, 1, 20)
const shadowMaterial = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .30, depthWrite: false })

// Local ship coordinates are shared by the interactive archive and combat.
export function buildCombatModel(ship: ShipEntity, clearance = false) {
  const model = buildShip(combatShipPreviewConfig(ship), clearance)
  if (ship.superweapon) fitSuperstructure(model, ship.superweapon)
  return model
}

// A stock ship may cross the LOD boundary repeatedly while the camera turns.
// Share the frozen geometry, but give each copy independent pivots and transforms.
function stockModel(ship: ShipEntity, designKey: string) {
  // The exercise ship also crosses the tactical zoom boundary. Its launchers
  // are generated meshes, so keep one immutable kit per stock exercise loadout.
  if ((ship.team !== 'enemy' && ship.templateId !== TEST_SHIP_ID) || ship.designLayout || ship.towerMount || ship.superweapon) {
    return batchDeckFittings(buildCombatModel(ship))
  }
  const key = ship.templateId + designKey
  let model = stockModels.get(key)
  if (!model) {
    model = batchDeckFittings(buildCombatModel(ship))
    stockModels.set(key, model)
  }
  return model.clone()
}

export function createShipVisual(ship: ShipEntity, scale: number, designKey = shipDesignKey(ship), compact = false, distant = false): ShipVisual {
  const group = new THREE.Group()
  const { length, beam } = shipContactDimensions(ship)
  let designerShip: THREE.Group
  if (compact) {
    const key = (distant ? 'far:' : '') + ship.templateId + designKey
    let template = tacticalTemplates.get(key)
    if (!template) {
      template = tacticalShip(buildShip(combatShipPreviewConfig(ship)), distant)
      tacticalTemplates.set(key, template)
    }
    designerShip = template.clone()
  } else {
    designerShip = stockModel(ship, designKey)
  }
  const weaponMounts = collectWeaponMounts(designerShip)
  if (!compact) weaponMounts.forEach(prepareGunPitch)
  if (compact && ship.superweapon) fitSuperstructure(designerShip, ship.superweapon)
  const designerScale = scale * combatModelScale(ship.templateId, ship.superweaponScale)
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
  return { group, shadow, compact, distant, simpleWake: distant, gallery, rotor, model: designerShip, weaponMounts, templateId: ship.templateId, scale, team: ship.team, design: ship, designKey }
}

const compactSpecialists = new Set(specialistClasses.map(entry => entry.templateId))

export function shipDetail(ship: ShipEntity, scale: number, allowCompact: boolean, wasDistant = false) {
  if (!allowCompact || ship.designLayout || ship.towerMount) return 'full'
  const pixels = shipContactDimensions(ship).length * scale
  if (ship.team === 'player') return pixels < 285 ? 'compact' : 'full'
  const eligible = compactSpecialists.has(ship.templateId) || isCoastalVessel(ship.templateId) ||
    ship.templateId === 'hull.enemy.destroyer.basic' || ship.templateId === 'hull.cruiser.basic'
  if (!eligible || pixels >= 220) return 'full'
  // Separate enter/exit thresholds prevent rebuilding mounts on small camera movements.
  return ship.team === 'enemy' && !ship.superweapon && pixels < (wasDistant ? 48 : 40) ? 'distant' : 'compact'
}

export function useTacticalModel(ship: ShipEntity, scale: number, allowCompact = false) {
  return shipDetail(ship, scale, allowCompact) !== 'full'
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

