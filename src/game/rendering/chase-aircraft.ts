import * as THREE from 'three'
import { shipContactDimensions } from '../simulation/ship-contact'
import type { AircraftEntity, CombatState } from '../simulation/types'
import { aircraftMotion, airframeModel, rigAircraft } from './aircraft-renderer'
import type { ChaseCamera } from './chase-camera'
import { siteHeight } from './facility-geometry'

const shadowPaint = new THREE.MeshBasicMaterial({
  color: 0x071623, transparent: true, opacity: .18, depthWrite: false,
})

function aircraft(kind: NonNullable<AircraftEntity['airframe']>) {
  const body = airframeModel(kind)
  body.castShadow = body.receiveShadow = true
  const yaw = new THREE.Group()
  yaw.add(body)
  const shadow = new THREE.Mesh(body.geometry, shadowPaint)
  const rig = new THREE.Group()
  rig.add(yaw, shadow)
  const underside = -new THREE.Box3().setFromObject(body, true).min.y
  return { rig, yaw, body, shadow, underside }
}

// In the chase view the airfields and sea already occupy the same depth
// buffer as ships. Draw the actual model here instead of transferring a
// separate WebGL canvas back to the overlay for every visible aircraft.
export class ChaseAircraft extends THREE.Group {
  private readonly active = new Map<string, ReturnType<typeof aircraft>>()

  update(planes: readonly AircraftEntity[], state: CombatState, chase?: ChaseCamera) {
    for (const item of this.active.values()) item.rig.visible = false
    if (chase) for (const plane of planes) {
      const { x, y, z } = plane.pos
      if (plane.phase === 'crashed' || chase.forwardDistance(x, y) <= 0) continue
      const kind = plane.airframe ?? 'bomber'
      let current = this.active.get(plane.id)
      if (!current || current.body.name !== kind) {
        current?.rig.removeFromParent()
        current = aircraft(kind)
        this.active.set(plane.id, current)
        this.add(current.rig)
      }
      const { rig, yaw, body, shadow, underside } = current
      const scale = chase.scaleAt(x, y, z)
      const pose = aircraftMotion(plane, state.tick, scale)
      const size = pose.pixelsPerUnit / scale
      const home = state.entities.get(plane.homeId)
      const deck = home?.kind === 'ship' ? shipContactDimensions(home).length * .035 : siteHeight
      // Takeoff height starts at the runway/deck. Blend out this offset by
      // cruise altitude, then use the same altitude as gunfire and smoke.
      const lift = plane.phase === 'takeoff' ? deck * Math.max(0, 1 - z / 150) : 0
      rig.visible = true
      rig.position.set(x, -y, 0)
      rig.rotation.z = -plane.angle - Math.PI / 2
      yaw.position.z = plane.phase === 'crashing' ? z : lift + Math.max(z, size * underside + 1)
      yaw.rotation.x = Math.PI / 2
      yaw.scale.setScalar(size)
      body.rotation.set(pose.pitch, 0, pose.roll, 'YXZ')
      rigAircraft(body, pose)

      // The sea shader does not sample the directional shadow map. Project
      // just the airframe at water level, where terrain and ships occlude it.
      shadow.visible = z > 0 && scale > .08
      shadow.position.z = .9
      shadow.rotation.x = Math.PI / 2
      shadow.scale.set(size, .02, size)
    }
    for (const [id, item] of this.active) {
      if (item.rig.visible) continue
      item.rig.removeFromParent()
      this.active.delete(id)
    }
  }
}
