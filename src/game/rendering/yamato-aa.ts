import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import kit from './assets/yamato-aa.json'
import { BLENDER_REFERENCE_LENGTH, blenderEquipment } from './blender-battleship'
import { stations, type Section } from '../data/yamato-aa'

const finish = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, metalness: .27 })

// Preserve Blender paint colours while keeping each moving axis to one draw call.
function movingPart(name: string, surfaces: typeof kit.parts.twinHousing) {
  const geometry = blenderEquipment(name, surfaces).children.map(child => {
    const mesh = child as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
    const colors = new THREE.BufferAttribute(new Float32Array(mesh.geometry.getAttribute('position').count * 3), 3)
    const { r, g, b } = mesh.material.color
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, r, g, b)
    return mesh.geometry.setAttribute('color', colors)
  })
  const group = new THREE.Group()
  group.name = name
  const mesh = new THREE.Mesh(mergeGeometries(geometry), finish)
  mesh.castShadow = mesh.receiveShadow = true
  group.add(mesh)
  return group
}

function mount(type: keyof typeof kit.pivots) {
  const base = blenderEquipment(type, kit.parts[`${type}Base`])
  const yaw = movingPart('aa-yaw', kit.parts[`${type}Housing`])
  const pitch = movingPart('aa-pitch', kit.parts[`${type}Tubes`])
  const pivot = kit.pivots[type]
  pitch.position.set(0, pivot.height, -pivot.forward)
  pitch.rotation.x = pivot.pitch
  yaw.add(pitch)
  return { base, yaw }
}

const mounts = { twin: mount('twin'), triple: mount('triple') }

function battery(section: Section) {
  const root = new THREE.Group()
  root.name = 'yamato-aa-' + section
  root.userData.batterySection = section
  const batches = new Map<THREE.Material, THREE.BufferGeometry[]>()
  const bounds: THREE.Box3[] = []
  for (const [type, x, offset, y] of stations[section]) {
    for (const side of [-1, 1]) {
      const yaw = mounts[type].yaw.clone()
      yaw.userData.aaIndex = bounds.length
      yaw.userData.aaType = type
      yaw.rotation.y = side > 0 ? Math.PI : 0
      yaw.position.set(x, y, side * offset)
      root.add(yaw)
      const box = new THREE.Box3().setFromObject(yaw, true)
      for (const mesh of mounts[type].base.children) {
        if (!(mesh instanceof THREE.Mesh)) continue
        const geometry = mesh.geometry.clone().applyMatrix4(yaw.matrix)
        geometry.computeBoundingBox()
        box.union(geometry.boundingBox)
        const batch = batches.get(mesh.material) ?? []
        batch.push(geometry)
        batches.set(mesh.material, batch)
      }
      bounds.push(box)
    }
  }
  for (const [material, batch] of batches) {
    const mesh = new THREE.Mesh(mergeGeometries(batch), material)
    mesh.castShadow = mesh.receiveShadow = true
    root.add(mesh)
  }
  return { root, bounds }
}

export const yamatoBatteries = { bridge: battery('bridge'), funnel: battery('funnel') }

const batteryBeam = 2 * Math.max(...Object.values(yamatoBatteries).flatMap(section =>
  section.bounds.map(box => Math.max(-box.min.z, box.max.z))))

export function galleryScale(length: number, beam: number, cruiser: boolean) {
  return cruiser ? .94 * beam / batteryBeam : length / BLENDER_REFERENCE_LENGTH
}
