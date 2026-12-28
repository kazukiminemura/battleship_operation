import * as THREE from 'three'

export function shipWaterlinePosition(model: THREE.Object3D, longitudinal: number, lateral = 0) {
  model.updateWorldMatrix(true, false)
  return new THREE.Vector3(
    longitudinal * Number(model.userData['waterlineLength']),
    0,
    lateral * Number(model.userData['waterlineBeam']),
  ).applyMatrix4(model.matrixWorld)
}

/** Project attachment points with the exact model and camera matrices used to draw the hull. */
export function projectShipWaterline(model: THREE.Object3D, camera: THREE.Camera, width: number, height: number, longitudinal: number, lateral = 0): [number, number] {
  camera.updateWorldMatrix(true, false)
  const point = shipWaterlinePosition(model, longitudinal, lateral).project(camera)
  return [(point.x + 1) * width / 2, (1 - point.y) * height / 2]
}
