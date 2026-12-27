import type { GunMountGeometry } from './gun-mount-geometry'
import type { WeaponType } from '../simulation/types'

export interface DesignedWeapon {
  id: string
  instanceId?: string
  name: string
  type: WeaponType
  mount: { x: number; y: number }
  rotation?: number
  mountHeight?: number
  gunGeometry?: GunMountGeometry
  launcherScale?: number
  designDimensions?: { length: number; beam: number }
  barrels?: number
  selected: boolean
}

export interface DesignedStructure {
  factoryGallery?: boolean
  instanceId: string
  partId: string
  name: string
  category: 'bridge' | 'funnel' | 'boiler' | 'turbine' | 'aux' | 'armor'
  mount: { x: number; y: number }
  rotation: number
  footprint: { length: number; beam: number }
  internal: boolean
}

/** Immutable-at-launch, normalized design contract shared by designer and combat. */
export interface ShipDesignLayout {
  concentratedArmor?: boolean
  weapons: DesignedWeapon[]
  structures: DesignedStructure[]
}
