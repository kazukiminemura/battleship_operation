import { MAX_MAIN_GUN_BARRELS, type WeaponType } from '../simulation/types'
import { MAX_TORPEDO_TUBES } from '../data/default-armament'

export function barrelCount(type: WeaponType | undefined, count: number) {
  const max = type === 'gun' ? MAX_MAIN_GUN_BARRELS : type === 'torpedo' ? MAX_TORPEDO_TUBES : 4
  return Math.min(max, Math.max(1, Math.round(count)))
}

// Keep the original one-to-four barrel layouts. Larger batteries share the
// same turret face, with a margin for the two outer sleeves.
export function barrelPitch(count: number, width: number, pitch: number) {
  return count <= 4 ? pitch : Math.min(pitch, width * .8 / (count - 1))
}
