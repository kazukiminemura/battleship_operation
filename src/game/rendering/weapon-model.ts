import { isGunMount, normalizedMountHeight, type GunMountGeometry } from '../data/gun-mount-geometry'
import * as THREE from 'three'
import type { DesignedWeapon } from '../data/ship-design-layout'
import type { HullCatalogEntry } from '../data/hull-catalog'
import { SHIP_SHAPES, modelDimensions, shipLengthToBeam } from '../data/ship-dimensions'
import { historicalProfile } from './historical-ship-profiles'
import { bowSheer } from './naval-geometry'
import { BLENDER_REFERENCE_LENGTH, blenderShipPart, type FleetKind } from './blender-battleship'
import { isMetricLauncher, metricArmament, MODEL_UNITS_PER_METRE } from './metric-armament'
import { barrelCount, barrelPitch } from './barrel-layout'
import { isDepthCharge } from '../simulation/depth-charge'

export const MATERIALS = {
  hull: new THREE.MeshStandardMaterial({ color: 0x59666a, roughness: 0.76, metalness: 0.18 }),
  armor: new THREE.MeshStandardMaterial({ color: 0x303a3e, roughness: 0.48, metalness: 0.52 }),
  metal: new THREE.MeshStandardMaterial({ color: 0x56636a, roughness: 0.5, metalness: 0.48 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x12181c, roughness: 0.48, metalness: 0.55 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x223f49, roughness: 0.17, metalness: 0.65 }),
  selection: new THREE.MeshBasicMaterial({ color: 0xf4cf6a, transparent: true, opacity: 0.78 }),
  torpedo: new THREE.MeshStandardMaterial({ color: 0x4c5555, roughness: 0.72, metalness: 0.25 }),
  aa: new THREE.MeshStandardMaterial({ color: 0x505a57, roughness: 0.72, metalness: 0.25 }),
  missile: new THREE.MeshStandardMaterial({ color: 0x515b5c, roughness: 0.72, metalness: 0.25 }),
}

export const MOUNT_LENGTH_SCALE = 0.42
export const MOUNT_BEAM_SCALE = 0.30

export function shipFrame(hull: HullCatalogEntry, armorBonus = 0) {
  const shape = SHIP_SHAPES[hull.templateId] ?? hull.shipType
  const dims = modelDimensions(hull.templateId, shape, armorBonus)
  const l = dims.l * MODEL_UNITS_PER_METRE
  const profile = historicalProfile(shape)
  const w = l / shipLengthToBeam(shape, hull.templateId)
  const h = hull.templateId.startsWith('hull.enemy.') && shape !== 'boss'
    ? dims.h * MODEL_UNITS_PER_METRE / .44
    : l * profile.freeboard / .44
  return { shape, profile, l, w, h }
}

// Keep the class kit's vertical profile and independently fit the developed beam.
export function hullShell({ profile, l, w }: ReturnType<typeof shipFrame>) {
  const hull = blenderShipPart(profile.kind, 'hull', l / BLENDER_REFERENCE_LENGTH)
  hull.scale.z *= profile.lengthToBeam / (l / w)
  return hull
}

export function deckRise(y: number, h: number) {
  return bowSheer(.5 - y * MOUNT_LENGTH_SCALE, h)
}

export function weaponMount(weapon: DesignedWeapon, units = MODEL_UNITS_PER_METRE) {
  const equipment = isDepthCharge(weapon.id) ? depthChargeMount(weapon.id) : metricArmament(weapon.id, barrelsFor(weapon))
  return { mount: equipment?.model ?? createWeapon(weapon, units), equipment }
}

export function addWeapon(ship: THREE.Group, weapon: DesignedWeapon, { l, w, h, profile }: ReturnType<typeof shipFrame>,
  seatY = h * .44 + deckRise(weapon.mount.y, h)) {
  // Grid compression positions mounts only. Rotating a weapon must not stretch it.
  const units = weapon.designDimensions ? MODEL_UNITS_PER_METRE : l / 242
  const { mount, equipment } = weaponMount(weapon, units)
  // Generic meshes are .78 and .46 units long. Start near an 8 m tube
  // or a 3.75 m missile rack, then apply the designer's size tier.
  const launcherScale = weapon.launcherScale ?? 1
  const weaponScale = equipment || weapon.gunGeometry ? 1
    : weapon.type === 'torpedo' ? 8 * MODEL_UNITS_PER_METRE / .78 * launcherScale
    : weapon.type === 'missile' ? 3.75 * MODEL_UNITS_PER_METRE / .46 * launcherScale
    : weapon.type === 'gun' ? 1 : Math.min(0.85, profile.gunScale)
  mount.scale.setScalar(weaponScale)
  mount.name = weapon.name
  const aftPair = profile.kind === 'destroyer' && weapon.mount.y > .55 && weapon.mount.y < .75
  const superfiring = weapon.type === 'gun' && Math.abs(weapon.mount.x) < .1 &&
    (aftPair || (weapon.mount.y < -.2 && weapon.mount.y > -.6))
  const barbetteHeight = isGunMount(weapon.type) && weapon.mountHeight !== undefined ? normalizedMountHeight(weapon.mountHeight) * (equipment ? MODEL_UNITS_PER_METRE : units) : superfiring ? profile.gunScale * (aftPair ? .31 : .24) : 0
  if (barbetteHeight > 0) {
    const radius = equipment ? equipment.width * .435 : weapon.gunGeometry ? Math.min(weapon.gunGeometry.bodyWidth * units, weapon.gunGeometry.bodyLength * units) * .4 : profile.gunScale * .35
    const barbette = mesh(barbetteGeometry(radius, barbetteHeight), MATERIALS.hull)
    barbette.name = `gun-pedestal-${weapon.instanceId ?? weapon.id}`
    barbette.position.set(-weapon.mount.y * l * MOUNT_LENGTH_SCALE, seatY + barbetteHeight / 2, weapon.mount.x * w * MOUNT_BEAM_SCALE)
    ship.add(barbette)
  }
  mount.position.set(-weapon.mount.y * l * MOUNT_LENGTH_SCALE, seatY + (equipment || weapon.gunGeometry ? 0 : 0.06 * weaponScale) + barbetteHeight, weapon.mount.x * w * MOUNT_BEAM_SCALE)
  // Retain the crosswise zero of the original four launcher layouts.
  const yaw = weapon.rotation === undefined
    ? (weapon.type === 'secondary' && weapon.mount.x !== 0 ? (weapon.mount.x < 0 ? 270 : 90) : weapon.mount.y > .34 ? 180 : 0)
    : weapon.rotation - (isMetricLauncher(weapon.id) ? 90 : 0)
  mount.rotation.y = -Math.PI / 2 - yaw * Math.PI / 180
  mount.userData = {
    ...mount.userData,
    weaponId: weapon.id,
    designInstanceId: weapon.instanceId,
    weaponType: weapon.type,
    mountHeight: weapon.mountHeight,
    baseRotationY: mount.rotation.y,
    canTraverse: weapon.type === 'gun' || weapon.type === 'secondary' || weapon.type === 'aa' || weapon.type === 'missile',
  }
  if (weapon.selected) mount.add(selectionRing(weapon.type === 'gun' ? 0.58 : 0.42))
  ship.add(mount)
}

// Fixed deck flange, armour drum and recessed bearing below the traversing gun.
// Keep the original envelope even on very shallow, designer-set pedestals.
const barbettes = new Map<string, THREE.BufferGeometry>()
function barbetteGeometry(radius: number, height: number) {
  const key = radius + '/' + height
  const cached = barbettes.get(key)
  if (cached) return cached
  const top = height / 2
  const lip = Math.min(height * .11, radius * .055)
  const section = [
    [1, -top], [1, -top + lip], [.94, -top + 2 * lip],
    [.94, top - 3 * lip], [.98, top - 2.5 * lip], [.98, top - 1.5 * lip],
    [.87, top - 1.5 * lip], [.87, top], [0, top],
  ] as const
  const geometry = new THREE.LatheGeometry(section.map(([r, y]) => new THREE.Vector2(radius * r, y)), 32)
  geometry.deleteAttribute('uv')
  barbettes.set(key, geometry)
  return geometry
}

function createWeapon(weapon: DesignedWeapon, modelScale: number): THREE.Group {
  const barrels = barrelsFor(weapon)
  // Custom guns without a bore profile use the same donor mesh on all hulls.
  const donor = weapon.type === 'gun' ? 'cruiser' : undefined
  if (weapon.gunGeometry) return gunTurret(1, barrels, donor, { geometry: weapon.gunGeometry, scale: modelScale })
  if (weapon.type === 'torpedo') return torpedoLauncher(barrels)
  if (weapon.type === 'aa') return aaGun(barrels)
  if (weapon.type === 'missile') return missileRack(barrels)
  return gunTurret(weapon.type === 'gun' ? 1 : 0.58, barrels, donor)
}

function mesh(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  const item = new THREE.Mesh(geometry, material)
  item.castShadow = true
  item.receiveShadow = true
  return item
}

function selectionRing(radius: number): THREE.Mesh {
  const ring = mesh(new THREE.TorusGeometry(radius, 0.018, 8, 72), MATERIALS.selection)
  ring.rotation.x = Math.PI / 2
  ring.position.y = 0.025
  ring.castShadow = false
  ring.receiveShadow = false
  return ring
}


function gunTurret(scale: number, barrels: number, kind: FleetKind | undefined, blueprint?: { geometry: GunMountGeometry; scale: number }): THREE.Group {
  const group = new THREE.Group()
  const housing = new THREE.Group()
  housing.name = 'gun-turret-housing'
  group.add(housing)
  if (kind) housing.add(blenderShipPart(kind, 'turret', scale))
  else {
  housing.add(mesh(new THREE.CylinderGeometry(0.36 * scale, 0.42 * scale, 0.12 * scale, 32), MATERIALS.dark))

  const armorShape = new THREE.Shape()
  armorShape.moveTo(-0.35, 0.28); armorShape.lineTo(0.35, 0.28)
  armorShape.lineTo(0.39, -0.12); armorShape.lineTo(0.24, -0.34)
  armorShape.lineTo(-0.24, -0.34); armorShape.lineTo(-0.39, -0.12); armorShape.closePath()
  const armorGeometry = new THREE.ExtrudeGeometry(armorShape, { depth: 0.20, bevelEnabled: true, bevelSize: 0.045, bevelThickness: 0.045, bevelSegments: 1, steps: 1 })
  armorGeometry.rotateX(Math.PI / 2)
  const body = mesh(armorGeometry, MATERIALS.metal)
  body.scale.setScalar(scale)
  body.position.y = 0.32 * scale
  housing.add(body)
  }

  if (blueprint) {
    const { geometry: g, scale: units } = blueprint
    const bounds = new THREE.Box3().setFromObject(housing)
    const size = bounds.getSize(new THREE.Vector3())
    housing.scale.set(g.bodyWidth * units / size.x, g.bodyHeight * units / size.y, g.bodyLength * units / size.z)
    const center = bounds.getCenter(new THREE.Vector3())
    housing.position.set(-center.x * housing.scale.x, -bounds.min.y * housing.scale.y, -center.z * housing.scale.z)
    const spacing = barrelPitch(barrels, g.bodyWidth, g.barrelSpacing) * units
    for (let i = 0; i < barrels; i++) {
      if (kind) {
        // Blender tube runs from -0.19 to -1.25 along Z with its axis at Y=.23.
        const barrel = new THREE.Group()
        const tube = blenderShipPart(kind, 'barrel')
        tube.position.set(0, -.23, .72)
        barrel.add(tube)
        // The Blender breech sleeve is .1524 units across, wider than the bore.
        const radial = Math.min(g.barrelRadius * units / .037, barrels > 4 ? spacing / .16 : Infinity)
        barrel.scale.set(radial, radial, g.barrelLength * units / 1.06)
        barrel.name = `gun-barrel-${i + 1}`
        barrel.position.set((i - (barrels - 1) / 2) * spacing, g.barrelHeight * units, -(g.barrelRoot + g.barrelLength / 2) * units)
        group.add(barrel)
        continue
      }
      const barrel = mesh(new THREE.CylinderGeometry(g.barrelRadius * units * .75, g.barrelRadius * units, g.barrelLength * units, 16), MATERIALS.metal)
      barrel.name = `gun-barrel-${i + 1}`
      barrel.rotation.x = Math.PI / 2
      barrel.position.set((i - (barrels - 1) / 2) * spacing, g.barrelHeight * units, -(g.barrelRoot + g.barrelLength / 2) * units)
      group.add(barrel)
      const bore = mesh(new THREE.CircleGeometry(g.barrelRadius * units * .6, 12), MATERIALS.dark)
      bore.rotation.y = Math.PI
      bore.position.set(barrel.position.x, barrel.position.y, -(g.barrelRoot + g.barrelLength) * units - .001)
      bore.name = barrel.name
      group.add(bore)
    }
    return group
  }

  const spacing = barrelPitch(barrels, .8, .18) * scale
  const first = -((barrels - 1) * spacing) / 2
  for (let i = 0; i < barrels; i++) {
    if (kind) {
      const barrel = blenderShipPart(kind, 'barrel', scale)
      if (barrels > 4) barrel.scale.x = barrel.scale.y = spacing / .16
      barrel.name = `gun-barrel-${i + 1}`
      barrel.position.x = first + i * spacing
      group.add(barrel)
      continue
    }
    const barrel = mesh(new THREE.CylinderGeometry(0.026 * scale, 0.04 * scale, 1.18 * scale, 18), MATERIALS.metal)
    barrel.name = `gun-barrel-${i + 1}`
    barrel.rotation.x = Math.PI / 2
    barrel.position.set(first + i * spacing, 0.23 * scale, -0.66 * scale)
    group.add(barrel)
    const sleeve = mesh(new THREE.CylinderGeometry(0.049 * scale, 0.055 * scale, 0.30 * scale, 12), MATERIALS.hull)
    sleeve.rotation.x = Math.PI / 2
    sleeve.position.set(first + i * spacing, 0.23 * scale, -0.36 * scale)
    group.add(sleeve)
    const blastBag = mesh(new THREE.SphereGeometry(1, 12, 8), MATERIALS.dark)
    blastBag.scale.set(0.075 * scale, 0.070 * scale, 0.13 * scale)
    blastBag.position.set(first + i * spacing, 0.23 * scale, -0.24 * scale)
    group.add(blastBag)
    const bore = mesh(new THREE.CircleGeometry(0.021 * scale, 12), MATERIALS.dark)
    bore.rotation.y = Math.PI
    bore.position.set(first + i * spacing, 0.23 * scale, -1.253 * scale)
    group.add(bore)
  }
  return group
}

// Both the dock's collision boxes and the battle model use these metre dimensions.
function depthChargeMount(id: string) {
  const rocket = id === 'weapon.torpedo.asw.depth'
  const heavy = id === 'weapon.torpedo.depth.ii'
  const width = rocket ? 2.2 : 1.8
  const model = new THREE.Group()
  const rack = new THREE.Group()
  rack.name = rocket ? 'depth-rocket-launcher' : 'depth-charge-rack'
  rack.scale.setScalar(MODEL_UNITS_PER_METRE)
  model.add(rack)
  const bed = mesh(new THREE.BoxGeometry(width, .22, rocket ? 3.5 : 2.75), MATERIALS.armor)
  bed.position.y = .11
  rack.add(bed)
  if (rocket) {
    const saddle = mesh(new THREE.BoxGeometry(1.94, .82, .72), MATERIALS.metal)
    saddle.position.y = .63
    rack.add(saddle)
    for (const x of [-.68, 0, .68]) {
      const tube = mesh(new THREE.CylinderGeometry(.29, .29, 3.05, 12), MATERIALS.missile)
      tube.position.set(x, 1.33, 0)
      tube.rotation.x = -.98
      const bore = mesh(new THREE.CircleGeometry(.23, 12), MATERIALS.dark)
      bore.rotation.x = -Math.PI / 2
      bore.position.y = 1.53
      tube.add(bore)
      rack.add(tube)
    }
  } else {
    for (const x of [-.78, .78]) {
      const rail = mesh(new THREE.BoxGeometry(.12, .46, 2.72), MATERIALS.metal)
      rail.position.set(x, .45, 0)
      rack.add(rail)
    }
    const radius = heavy ? .54 : .38
    for (const z of heavy ? [-.62, .62] : [-.88, 0, .88]) {
      const drum = mesh(new THREE.CylinderGeometry(radius, radius, 1.41, 12), MATERIALS.dark)
      drum.position.set(0, .22 + radius, z)
      drum.rotation.z = Math.PI / 2
      rack.add(drum)
    }
  }
  return { model, width: width * MODEL_UNITS_PER_METRE }
}

function torpedoLauncher(barrels: number): THREE.Group {
  const group = new THREE.Group()
  group.add(mesh(new THREE.CylinderGeometry(.16, .19, .09, 16), MATERIALS.torpedo))
  const count = barrelCount('torpedo', barrels)
  for (let i = 0; i < count; i++) {
    const tube = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.78, 16), MATERIALS.metal)
    tube.name = `torpedo-tube-${i + 1}`
    tube.rotation.x = Math.PI / 2
    tube.position.set((i - (count - 1) / 2) * 0.09, 0.08, 0)
    group.add(tube)
    const opening = mesh(new THREE.CircleGeometry(.027, 12), MATERIALS.dark)
    opening.name = tube.name
    opening.rotation.y = Math.PI
    opening.position.set(tube.position.x, .08, -.391)
    group.add(opening)
  }
  for (const z of [-.22, .22]) {
    const band = mesh(new THREE.BoxGeometry(count * .09, .092, .036), MATERIALS.hull)
    band.position.set(0, .08, z)
    group.add(band)
  }
  return group
}

function aaGun(barrels: number): THREE.Group {
  const group = new THREE.Group()
  group.add(mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.12, 16), MATERIALS.aa))
  const count = Math.min(4, Math.max(1, barrels))
  for (let i = 0; i < count; i++) {
    const x = (i - (count - 1) / 2) * 0.05
    const barrel = mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.5, 10), MATERIALS.dark)
    barrel.rotation.x = Math.PI / 2
    barrel.position.set(x, 0.12, -0.24)
    group.add(barrel)
  }
  return group
}

function missileRack(barrels: number): THREE.Group {
  const group = new THREE.Group()
  const count = Math.min(4, Math.max(1, barrels))
  const base = mesh(new THREE.CylinderGeometry(.18, .21, .10, 16), MATERIALS.missile)
  group.add(base)
  for (let i = 0; i < count; i++) {
    const x = (i - (count - 1) / 2) * .112
    const cell = mesh(new THREE.BoxGeometry(.106, .112, .42), MATERIALS.metal)
    cell.position.set(x, .144, 0)
    cell.rotation.x = .23
    for (const z of [-.21, .21]) {
      const cap = mesh(new THREE.BoxGeometry(.112, .12, .025), MATERIALS.dark)
      cap.position.z = z
      cell.add(cap)
    }
    group.add(cell)
  }
  return group
}

function barrelsFor(weapon: DesignedWeapon): number {
  if (weapon.barrels) return barrelCount(weapon.type, weapon.barrels)
  if (weapon.id.includes('single') || weapon.id === 'weapon.gun.76mm.patrol' || weapon.id === 'weapon.gun.40mm.boat') return 1
  if (weapon.id.includes('twin')) return 2
  if (weapon.id.includes('460mm') || weapon.id.includes('406mm')) return 3
  return 2
}
