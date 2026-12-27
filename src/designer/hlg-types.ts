import type { EngineType } from '../game/data/propulsion'
import type { SystemRatings } from '../game/data/system-ratings'
import type { PlayerShipType } from '../game/data/masterdata'
import type { WeaponType } from '../game/simulation/types'

export type HLGComponentCategory = 'weapon' | 'bridge' | 'funnel' | 'boiler' | 'turbine' | 'aux' | 'armor'

export type HLGZone = 'fore' | 'mid' | 'aft' | 'side' | 'deck' | 'internal'

export type HLGRotation = 0 | 90 | 180 | 270

export type HLGCell = { c: number; r: number }

export type HLGFootprint = { w: number; h: number }

export type ArmorDefenseKey = 'none' | '10cm' | '12cm' | '14cm' | '15cm' | '20cm' | '25cm' | '31cm' | '36cm' | '38cm' | '41cm' | '43cm' | '46cm' | '51cm' | '56cm' | '61cm'

export interface HLGPartDefinition {
  engineType?: EngineType
  fixedRotation?: HLGRotation
  seriesId?: string
  deckSupport?: 'pivot' | 'base'
  vital?: boolean
  weaponFamily?: string
  weaponDescription?: string
  partId: string
  name: string
  category: HLGComponentCategory
  type?: WeaponType
  footprint: HLGFootprint
  weight: number
  cost: number
  allowedShipClasses: PlayerShipType[]
  allowedZones: HLGZone[]
  barrels?: number
  ammo?: number
  firepower?: number
  antiAir?: number
  accuracy?: number
  reload?: number
  requires?: Partial<Record<'funnelCapacity' | 'power', number>>
  provides?: Partial<Record<'power' | 'smokeExhaust' | 'command' | 'aaControl' | 'accuracyAssist', number>>
}

export interface HLGComponentInstance {
  factoryGallery?: boolean
  instanceId: string
  partId: string
  category: HLGComponentCategory
  cell: HLGCell
  rotation: HLGRotation
  barrels?: number
  weaponSlot?: number
  auxSlot?: number
  mountHeight?: number
}

export interface HLGDesign {
  funnelStock?: Record<string, number>
  hullTemplateId: string
  shipClass: PlayerShipType
  gridVersion: number
  armorPlan: { belt: number | ArmorDefenseKey; deck: number | ArmorDefenseKey; bulkhead: number }
  components: HLGComponentInstance[]
}

export interface HLGGridSpec {
  cols: number
  rows: number
  lengthCells: number
  beamCells: number
  centerC: number
  topR: number
  lengthM: number
  beamM: number
}

export interface HLGStats {
  systems: SystemRatings
  galleryPower: number
  totalWeight: number
  maxWeight: number
  totalFirepower: number
  totalAntiAir: number
  avgAccuracy: number
  speed: number
  turnRate: number
  powerRequired: number
  powerProvided: number
  steamSupply: number
  nuclearOutput: number
  gasOutput: number
  shaftPower: number
  boilerPowerProvided: number
  turbinePowerRequired: number
  turbinePowerProvided: number
  auxPowerRequired: number
  smokeRequired: number
  smokeProvided: number
  command: number
  armorDefense: number
  deckDefense: number
  underwaterDefense: number
  armorWeight: number
  vitalPartRatio: number
  defenseScheme: '集中防御' | '完全防御'
  beltArmorLabel: string
  deckArmorLabel: string
  warnings: string[]
  canDeploy: boolean
}

export interface ArmorDefenseOption {
  key: ArmorDefenseKey
  label: string
  armorDefense: number
  underwaterDefense: number
  weightAtFullVp: number
}
