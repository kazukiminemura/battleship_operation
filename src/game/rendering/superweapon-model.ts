import type * as THREE from 'three'
import type { ShipEntity } from '../simulation/types'
import { flagshipShell, fitHeavyArmor } from './flagship-kit'

const hulls = { 疾風: 'hayate', 天蓋: 'tengai', 大和城: 'yamato' } as const

// Ship-local +X is the bow and +Y is up. Match the shared 340 m weapon layout.
// Keep the original training axes, trunnions and barbettes on the centreline.
export function fitSuperstructure(ship: THREE.Group, name: NonNullable<ShipEntity['superweapon']>) {
  const unit = Number(ship.userData.waterlineLength) / 340
  const { model, bridge, outlets, ends, peak } = flagshipShell(hulls[name], unit)
  const mounts = ship.children.filter(part => part.userData.weaponId || part.name.startsWith('gun-pedestal-'))
  model.name = name
  ship.clear()
  ship.add(model, bridge, ...mounts)
  ship.userData.mastTip = peak.toArray()
  ship.userData.funnelOutlets = outlets
  ship.userData.shellEnds = ends
  ship.userData.shellScale = [unit, unit, unit]
  if (name === '大和城') {
    for (const mount of mounts) {
      if (mount.userData.weaponType === 'gun') fitHeavyArmor(mount, unit)
    }
  }
}
