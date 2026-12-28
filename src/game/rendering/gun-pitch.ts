import { Box3, Group, Matrix4, type Object3D } from 'three'
import { batchRigidMeshes } from './mount-parts'

const axisName = 'gun-pitch'
export function gunPitchAxis(mount: Group) {
  return mount.children.find((child): child is Group => child instanceof Group && child.name === axisName)
}

// All tubes on a mount share a trunnion. Work in mount space so designer
// rotations, nested Blender assemblies and pre-scaled tubes use the same axis.
export function prepareGunPitch(mount: Group) {
  const type = mount.userData.weaponType
  if (type !== 'gun' && type !== 'secondary' && type !== 'aa') return
  const tubes: Object3D[] = []
  mount.traverse(node => { if (node.name.startsWith('gun-barrel-')) tubes.push(node) })
  if (!tubes.length) return

  mount.updateWorldMatrix(true, true)
  const inverse = mount.matrixWorld.clone().invert()
  const axis = new Group()
  axis.name = axisName
  const local = new Matrix4()
  for (const tube of tubes) {
    local.multiplyMatrices(inverse, tube.matrixWorld).decompose(tube.position, tube.quaternion, tube.scale)
    axis.add(tube)
  }
  const sockets = mount.userData.trunnion
  if (sockets) axis.position.set(0, sockets.y, sockets.z)
  else {
    const box = new Box3().setFromObject(axis, true)
    axis.position.set(0, (box.min.y + box.max.y) / 2, box.max.z)
  }
  for (const tube of tubes) tube.position.sub(axis.position)
  mount.add(axis)
  return axis
}

export function batchWeaponMount(mount: Group) {
  const axis = gunPitchAxis(mount)
  if (axis) {
    axis.removeFromParent()
    batchRigidMeshes(axis)
  }
  batchRigidMeshes(mount)
  if (axis) mount.add(axis)
}
