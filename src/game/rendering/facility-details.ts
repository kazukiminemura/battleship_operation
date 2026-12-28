import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import kit from '../../assets/harbor/fittings.json'
import { airfield, airfieldSites } from '../data/airfield'
import { batterySpec } from '../data/coastal-battery'
import { buildingSite, facilities } from '../data/facilities'
import { fuelTank, warehouse } from '../data/port'
import type { BuildingEntity } from '../simulation/types'

type Part = keyof typeof kit.parts
const palette = kit.palette.map(rgb => new THREE.Color(rgb))
const cache = new Map<string, THREE.BufferGeometry>()
const metal = new THREE.MeshStandardMaterial({
  vertexColors: true, flatShading: true, roughness: .59, metalness: .32,
})

function fitting(name: Part) {
  const { positions, colors, indices } = kit.parts[name]
  const geometry = new THREE.BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  const rgb = new Float32Array(colors.length * 3)
  colors.forEach((id, i) => palette[id]!.toArray(rgb, i * 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3))
  return geometry
}

// Eaves rise with the wall, while the roof pitch follows the building width.
function shed(model: typeof facilities.hangar) {
  const geometry = fitting('shed')
  const p = geometry.getAttribute('position')
  const wall = model.roof * .72
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i)
    p.setZ(i, z < 42 ? z * wall / 42 : wall + (z - 42) * model.length / 144)
  }
  return geometry.scale(model.length / 144, model.depth / 136, 1)
}

function airfieldDetails() {
  const parts: THREE.BufferGeometry[] = []
  const { length, depth, roof } = facilities.hangar
  for (const site of airfieldSites) {
    if (site.kind === 'tower') {
      parts.push(fitting('tower').translate(site.x, -site.y, 0))
      continue
    }
    parts.push(shed(facilities.hangar).translate(site.x, -site.y, 0))
    parts.push(fitting('door').scale(length / 144, depth / 136, roof * .72 / 42).translate(site.x, -site.y, 0))
    parts.push(fitting('plane').translate(site.x, -airfield.lane - 30, 0))
  }
  return mergeGeometries(parts)
}

function mesh(key: string, base: number, make: () => THREE.BufferGeometry) {
  let geometry = cache.get(key)
  if (!geometry) {
    geometry = make()
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
    cache.set(key, geometry)
  }
  const model = new THREE.Mesh(geometry, metal)
  model.name = 'detail-' + key
  model.position.z = base
  model.castShadow = model.receiveShadow = true
  return model
}

// Portal crane bogies sit on the outer piers, beyond the container rows.
// Opposing jibs extend over the two basins. The station owns both cranes.
export function quayDetails(base: number) {
  return mesh('quay', base, () => mergeGeometries([
    fitting('crane').translate(-625, -462, 0),
    fitting('crane').rotateZ(Math.PI).translate(625, -497, 0),
  ]))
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

export function disposeFacilityDetails() {
  for (const geometry of cache.values()) geometry.dispose()
  cache.clear()
  metal.dispose()
}
