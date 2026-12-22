import type * as THREE from 'three'
import type { ShipEntity } from '../simulation/types'

export function updateWeaponTraverse(mounts: readonly THREE.Group[], ship: ShipEntity): void {
  for (const t of ship.traverse?.mounts ?? []) {
    const mount = mounts[t.visual]
    if (mount) mount.rotation.y = t.yaw
  }
}
