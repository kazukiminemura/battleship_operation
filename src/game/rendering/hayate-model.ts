import * as THREE from 'three'
import { HAYATE_HULL, HAYATE_PIVOTS, HAYATE_SIZE, HAYATE_WEAPONS } from '../data/hayate'
import { MODEL_UNITS_PER_METRE } from '../data/ship-dimensions'
import { hayate as parts } from './ship-models'

const unit = MODEL_UNITS_PER_METRE
const steel = new Map<string, THREE.MeshStandardMaterial>()

// The source uses absolute metres. Keep the hull, launcher and the two
// independently traversing gun assemblies on the same waterline origin.
function surface(key: keyof typeof parts, name: string): THREE.Group {
  const group = new THREE.Group()
  group.name = name
  group.userData.assetSource = 'Blender'
  for (const { color, positions, indices } of parts[key]) {
    const id = color.join(',')
    let material = steel.get(id)
    if (!material) {
      material = new THREE.MeshStandardMaterial({
        color: new THREE.Color().fromArray(color), roughness: .66, metalness: .18, flatShading: true,
      })
      steel.set(id, material)
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setIndex(indices)
    geometry.scale(unit / 1000, unit / 1000, unit / 1000)
    const mesh = new THREE.Mesh(geometry, material)
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
  return group
}

function assemble(): THREE.Group {
  const ship = new THREE.Group()
  ship.name = HAYATE_HULL.name
  ship.userData.waterlineLength = HAYATE_SIZE.length * unit
  ship.userData.waterlineBeam = HAYATE_SIZE.beam * unit
  const hull = surface('shell', 'blender-hull')
  hull.add(surface('hull', 'hayate-deck'))
  ship.add(hull, surface('bridge', 'hayate-bridge'))
  // Keep the original plating for bow foam even on the reduced tactical model.
  ship.userData.shellScale = [unit / 1000, unit / 1000, unit / 1000]
  const ends: Record<number, THREE.Vector3[]> = { 1: [], [-1]: [] }
  for (const { positions } of parts.shell) {
    for (let i = 0; i < positions.length; i += 3) {
      const v = new THREE.Vector3().fromArray(positions, i)
      if (Math.abs(v.x) > HAYATE_SIZE.length * 140) ends[Math.sign(v.x)]!.push(v)
    }
  }
  ship.userData.shellEnds = ends

  for (const weapon of HAYATE_WEAPONS) {
    const fixed = weapon.type === 'missile'
    const mount = fixed ? surface('launcher', weapon.name) : new THREE.Group()
    if (!fixed) {
      const forward = weapon.type === 'gun'
      const housing = surface(forward ? 'forwardHousing' : 'aftHousing', 'gun-turret-housing')
      const barrel = surface(forward ? 'forwardBarrel' : 'aftBarrel', 'gun-barrel-1')
      // Turret yaw zero points down local -Z. Undo the Blender rest pose
      // inside the pivot so simulation yaw can be assigned directly.
      mount.position.x = (forward ? HAYATE_PIVOTS.gun : HAYATE_PIVOTS.secondary) * unit
      mount.rotation.y = (forward ? -1 : 1) * Math.PI / 2
      mount.updateMatrix()
      const local = mount.matrix.clone().invert()
      housing.applyMatrix4(local)
      barrel.applyMatrix4(local)
      mount.add(housing, barrel)
    }
    mount.name = weapon.name
    Object.assign(mount.userData, {
      weaponId: weapon.id, weaponType: weapon.type, designInstanceId: weapon.mounts?.[0]?.instanceId ?? weapon.id,
      baseRotationY: mount.rotation.y, canTraverse: !fixed, assetSource: 'Blender',
    })
    ship.add(mount)
  }
  ship.scale.setScalar(1.05)
  return ship
}

let template: THREE.Group | undefined

export function buildHayate(): THREE.Group {
  template ??= assemble()
  return template.clone()
}
