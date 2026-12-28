import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import kit from '../../assets/harbor/fittings.json'
import { airfield, airfieldSites } from '../data/airfield'
import { batterySpec } from '../data/coastal-battery'
import { buildingSite, facilities } from '../data/facilities'
import { fuelTank, portSites, warehouse } from '../data/port'
import type { BuildingEntity } from '../simulation/types'
import { destructionScars } from './runway-damage'
import { cranes, hangarRoof, parkedVehicle, yardVehicles } from './facility-layout'
import { navigationLamps } from './harbor-finish'

type Part = keyof typeof kit.parts
const palette = kit.palette.map(rgb => new THREE.Color(rgb))
const cache = new Map<string, THREE.BufferGeometry>()
const metal = navigationLamps(new THREE.MeshStandardMaterial({
  vertexColors: true, flatShading: true, roughness: .64, metalness: .32,
}))

function fitting(name: Part) {
  const { positions, colors, indices } = kit.parts[name]
  const geometry = new THREE.BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  const rgb = new Float32Array(colors.length * 3)
  colors.forEach((id, i) => palette[id]!.toArray(rgb, i * 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3))
  const lights = Float32Array.from(colors, id => id === 7 ? 1.65 : id === 11 ? 2.3 : 0)
  geometry.setAttribute('lamp', new THREE.BufferAttribute(lights, 1))
  return geometry
}

// Eaves rise with the wall, while the roof pitch follows the building width.
function shed(model: typeof facilities.hangar, part: Part = 'shed') {
  const geometry = fitting(part)
  const p = geometry.getAttribute('position')
  const wall = model.roof * .72
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i)
    p.setZ(i, z < 42 ? z * wall / 42 : wall + (z - 42) * model.length / 144)
  }
  return geometry.scale(model.length / 144, model.depth / 136, 1)
}

function equipment({ kind, x, y, turn }: { kind: Part; x: number; y: number; turn: number }) {
  return fitting(kind).rotateZ(turn).translate(x, -y, 0)
}

function airfieldDetails() {
  const parts: THREE.BufferGeometry[] = []
  const { length, depth, roof } = facilities.hangar
  for (const site of airfieldSites) {
    if (site.kind === 'tower') {
      parts.push(fitting('tower').translate(site.x, -site.y, 0))
      continue
    }
    const style = hangarRoof(site.x)
    const x = site.x
    parts.push(shed(facilities.hangar, 'hangar').translate(x, -site.y, 0))
    if (style !== 'monitor') {
      parts.push(shed(facilities.hangar, style === 'arch' ? 'arch' : 'ridge').translate(x, -site.y, 0))
    }
    parts.push(fitting('door').scale(length / 144, depth / 136, roof * .72 / 42).translate(x, -site.y, 0))
    parts.push(equipment(parkedVehicle(x)))
  }
  return mergeGeometries(parts)
}

function cached(key: string, make: () => THREE.BufferGeometry) {
  let geometry = cache.get(key)
  if (!geometry) {
    geometry = make()
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
    cache.set(key, geometry)
  }
  return geometry
}

function mesh(key: string, base: number, make: () => THREE.BufferGeometry) {
  const model = new THREE.Mesh(cached(key, make), metal)
  model.name = 'detail-' + key
  model.position.z = base
  model.castShadow = model.receiveShadow = true
  return model
}

// Portal crane bogies sit on the outer piers, beyond the container rows.
// Opposing jibs extend over the two basins. The station owns both cranes.
export function quayDetails(base: number) {
  return mesh('quay', base, () => mergeGeometries(cranes.map(equipment)))
}

export function yardDetails(base: number) {
  return mesh('yard', base, () => mergeGeometries([fitting('yard'), ...yardVehicles.map(equipment)]))
}

export function rubble(type: 'collapse' | 'buckled') {
  return cached(type, () => fitting(type)).clone()
}

// Keep all intact tanks and all intact sheds in two instanced draws. Their
// individual bases, visibility and destruction still belong to the simulation.
export class StoreFittings extends THREE.Group {
  private readonly transform = new THREE.Matrix4()
  private readonly tanks = this.stores('tank', 'tank')
  private readonly sheds = this.stores('warehouse', 'shed')

  private stores(key: string, shape: Part) {
    const batch = new THREE.InstancedMesh(cached(key, () => fitting(shape)), metal, portSites.length)
    batch.name = 'detail-' + key
    batch.receiveShadow = batch.castShadow = true
    batch.count = 0
    this.add(batch)
    return batch
  }

  update(sites: readonly BuildingEntity[], origin: THREE.Vector3, base: number) {
    const tanks = this.tanks, sheds = this.sheds
    const oldTanks = tanks.count, oldSheds = sheds.count
    tanks.count = sheds.count = 0
    let changed = false
    const transform = this.transform
    for (const b of sites) {
      if (b.destroyed || b.pos.z < 0) continue
      const batch = b.templateId === fuelTank ? tanks : b.templateId === warehouse ? sheds : undefined
      if (!batch || batch.count >= portSites.length) continue
      const x = b.pos.x - origin.x, y = -b.pos.y - origin.y
      if (Math.abs(x) > 900 || Math.abs(y) > 610) continue
      const i = batch.count++
      batch.getMatrixAt(i, transform)
      if (transform.elements[12] === x && transform.elements[13] === y && transform.elements[14] === base) continue
      batch.setMatrixAt(i, transform.makeTranslation(x, y, base))
      changed = true
    }
    if (changed || oldTanks !== tanks.count || oldSheds !== sheds.count) {
      for (const batch of [tanks, sheds]) {
        batch.instanceMatrix.needsUpdate = true
        batch.computeBoundingSphere()
      }
    }
  }

  dispose() {
    this.tanks.dispose()
    this.sheds.dispose()
  }
}

// Replay the same 16 direct impacts and fixed destruction scars as the map.
// A hit only updates the instance buffer. It does not rebuild the airfield.
export class RunwayScars extends THREE.InstancedMesh {
  private hits?: BuildingEntity['runwayHits']
  private destroyed = false

  constructor(base: number) {
    super(cached('crater', () => fitting('crater')), metal, 16 + destructionScars.length)
    this.name = 'runway-scars'
    this.position.z = base + .48
    this.receiveShadow = true
    this.count = 0
  }

  update(site: BuildingEntity) {
    if (this.hits === site.runwayHits && this.destroyed === site.destroyed) return
    this.hits = site.runwayHits
    this.destroyed = site.destroyed
    this.count = 0
    const transform = new THREE.Matrix4(), scale = new THREE.Vector3()
    const impact = (x: number, y: number, size: number) => {
      transform.makeRotationZ(x * .035)
      transform.scale(scale.set(size, size * .85, size * .61))
      this.setMatrixAt(this.count++, transform.setPosition(x, -y, 0))
    }
    for (const hit of this.hits?.slice(-16) ?? []) impact(hit.along, hit.across, airfield.width * .27)
    if (this.destroyed) for (const scar of destructionScars) {
      impact(scar.along * airfield.runway, scar.across * airfield.width, airfield.width * .44)
    }
    this.instanceMatrix.needsUpdate = true
    this.computeBoundingSphere()
  }
}

// Use the parent site's base elevation and rotation (including the N/S runway).
// The fittings have no effect on hit detection, targeting or blast damage.
export function facilityDetails(building: BuildingEntity, base: number) {
  if (building.destroyed || building.pos.z < 0) return
  const id = building.templateId
  if (id === fuelTank) return mesh('tank', base, () => fitting('tank'))
  if (id === warehouse) return mesh('warehouse', base, () => fitting('shed'))
  const kind = buildingSite(id)
  if (kind === 'airfield') return mesh(kind, base, airfieldDetails)
  if (kind === 'depot') return mesh(kind, base, () => shed(facilities.depot))
  const detail = mesh(kind, base, () => fitting(kind))
  if (kind === 'battery') detail.scale.setScalar(batterySpec(id)!.scale)
  return detail
}

let beaconMaterial: THREE.PointsMaterial | undefined

function signalGlow() {
  const n = 32
  const pixels = new Uint8Array(n * n * 4)
  for (let i = 0; i < n * n; i++) {
    const x = (i % n + .5) / n * 2 - 1, y = (Math.floor(i / n) + .5) / n * 2 - 1
    const r2 = x * x + y * y
    pixels.set([255, 255, 255, 255 * Math.exp(-6 * r2) * Math.max(0, 1 - r2)], i * 4)
  }
  const map = new THREE.DataTexture(pixels, n, n)
  map.magFilter = map.minFilter = THREE.LinearFilter
  map.needsUpdate = true
  return new THREE.PointsMaterial({
    map, size: 58, vertexColors: true, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, opacity: .66,
  })
}

// A single depth-tested layer adds soft halos. The lights are attached to
// the airfield itself, so a north-south strip and its lights turn together.
export function siteBeacons(site: THREE.BufferGeometry) {
  const lamps = site.userData.lamps as number[] | undefined
  if (!lamps?.length) return
  const positions: number[] = [], colors: number[] = []
  const tint = new THREE.Color()
  for (let i = 0; i < lamps.length; i += 4) {
    positions.push(lamps[i]!, lamps[i + 1]!, lamps[i + 2]! + .5)
    tint.setHex(lamps[i + 3]!)
    colors.push(tint.r, tint.g, tint.b)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  const lights = new THREE.Points(geometry, beaconMaterial ??= signalGlow())
  lights.name = 'site-beacons'
  lights.raycast = () => {}
  return lights
}

export function disposeFacilityDetails() {
  beaconMaterial?.map?.dispose()
  beaconMaterial?.dispose()
  beaconMaterial = undefined
  for (const geometry of cache.values()) geometry.dispose()
  cache.clear()
  metal.dispose()
}
