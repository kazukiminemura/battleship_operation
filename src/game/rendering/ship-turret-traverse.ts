import type * as THREE from 'three'
import type { ShipEntity } from '../simulation/types'
import { gunPitchAxis } from './gun-pitch'

export function updateWeaponTraverse(mounts: readonly THREE.Group[], ship: ShipEntity): void {
  for (const t of ship.traverse?.mounts ?? []) {
    const mount = mounts[t.visual]
    if (!mount) continue
    mount.rotation.y = t.yaw
    const axis = gunPitchAxis(mount)
    if (axis) axis.rotation.x = t.pitch ?? 0
  }
}
