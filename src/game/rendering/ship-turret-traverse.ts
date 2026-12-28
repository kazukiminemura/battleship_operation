import type * as THREE from 'three'
import type { ShipEntity } from '../simulation/types'
import { gunPitchAxis } from './gun-pitch'

export function updateWeaponTraverse(mounts: readonly THREE.Group[], ship: ShipEntity): void {
  for (const t of ship.traverse?.mounts ?? []) {
    const mount = mounts[t.visual]
    if (!mount) continue
    // Cloning a side-facing mount can encode its yaw as two extra half-turns.
    mount.rotation.set(0, t.yaw, 0)
    const axis = gunPitchAxis(mount)
    if (axis) axis.rotation.x = t.pitch ?? 0
  }
}
