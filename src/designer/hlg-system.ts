import { engineSeries, type EngineType } from '../game/data/propulsion'
import { MAX_TORPEDO_TUBES, STARTER_TORPEDO_TUBES } from '../game/data/default-armament'
import { exhaustParts } from '../game/data/exhaust'
import { isMachinery, isSharedDeckPart } from './design-area'
import { isMetricLauncher } from '../game/rendering/metric-armament'
import { designHullSize } from '../game/data/hull-size'
import { systemRatings, type SystemRatings } from '../game/data/system-ratings'
import { bridgeMark, bridgeModels, equipmentSeries } from '../game/data/equipment-series'
import { specifications } from '../game/data/extended-weapons'
import { isDebugBattery } from '../game/data/debug-batteries'
import { TICKS_PER_SECOND } from '../game/simulation/ticker'
import { galleryRating, gallerySection } from '../game/data/yamato-aa'
import { SHIP_SHAPES } from '../game/data/ship-dimensions'
import { DESIGN_CELL_METERS, normalizedMountHeight } from '../game/data/gun-mount-geometry'
import { barrelsInterfere, bodiesInterfere, gunClearance, cellToMount, weaponFitsHull, obstructsLaunch, previewWeapon } from './gun-clearance'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import type { PlayerShipType, WeaponTemplate } from '../game/data/masterdata'
import { MAX_MAIN_GUN_BARRELS, MAX_WEAPON_SLOTS, type WeaponType } from '../game/simulation/types'
import { WEAPON_SHOP } from '../game/data/weapon-shop'
import { firingArcForWeapon } from '../game/simulation/firing-arcs'
import { isDepthCharge } from '../game/simulation/depth-charge'
import { getDefaultLoadout, PLAYER_AMMO_MULTIPLIER, retiredGunId, starterGun, starterGunPart } from '../game/data/weapon-catalog'
import type { DesignedWeapon, ShipDesignLayout } from '../game/data/ship-design-layout'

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

const GRID_CELL_METERS = DESIGN_CELL_METERS
const GRID_MARGIN_CELLS = 2
const HLG_GRID_VERSION = 3
const FOOTPRINT_SCALE = 2
export const ARMOR_DEFENSE_OPTIONS: ArmorDefenseOption[] = [
  { key: '61cm', label: '対61cm', armorDefense: 90, underwaterDefense: 65, weightAtFullVp: 30000 },
  { key: '56cm', label: '対56cm', armorDefense: 83, underwaterDefense: 50, weightAtFullVp: 24000 },
  { key: '51cm', label: '対51cm', armorDefense: 77, underwaterDefense: 40, weightAtFullVp: 18000 },
  { key: '46cm', label: '対46cm', armorDefense: 70, underwaterDefense: 30, weightAtFullVp: 13000 },
  { key: '43cm', label: '対43cm', armorDefense: 58, underwaterDefense: 28, weightAtFullVp: 9000 },
  { key: '41cm', label: '対41cm', armorDefense: 47, underwaterDefense: 26, weightAtFullVp: 7000 },
  { key: '38cm', label: '対38cm', armorDefense: 38, underwaterDefense: 25, weightAtFullVp: 5000 },
  { key: '36cm', label: '対36cm', armorDefense: 30, underwaterDefense: 24, weightAtFullVp: 3500 },
  { key: '31cm', label: '対31cm', armorDefense: 25, underwaterDefense: 23, weightAtFullVp: 2000 },
  { key: '25cm', label: '対25cm', armorDefense: 20, underwaterDefense: 22, weightAtFullVp: 1000 },
  { key: '20cm', label: '対20cm', armorDefense: 15, underwaterDefense: 21, weightAtFullVp: 500 },
  { key: '15cm', label: '対15cm', armorDefense: 10, underwaterDefense: 20, weightAtFullVp: 250 },
  { key: '14cm', label: '対14cm', armorDefense: 8, underwaterDefense: 20, weightAtFullVp: 100 },
  { key: '12cm', label: '対12cm', armorDefense: 6, underwaterDefense: 20, weightAtFullVp: 80 },
  { key: '10cm', label: '対10cm', armorDefense: 3, underwaterDefense: 20, weightAtFullVp: 40 },
  { key: 'none', label: '無防御', armorDefense: 1, underwaterDefense: 10, weightAtFullVp: 0 },
]

const ARMOR_OPTION_BY_KEY: Record<ArmorDefenseKey, ArmorDefenseOption> = Object.fromEntries(ARMOR_DEFENSE_OPTIONS.map(option => [option.key, option])) as Record<ArmorDefenseKey, ArmorDefenseOption>

const WEAPON_META: Record<string, { weight: number; firepower?: number; antiAir?: number; reload: number; accuracy: number; barrels: number }> = {
  'weapon.gun.127mm.ap': { weight: 360, firepower: 27, reload: 7.5, accuracy: 0.76, barrels: 2 },
  'weapon.gun.152mm.twin': { weight: 520, firepower: 38, reload: 10, accuracy: 0.78, barrels: 2 },
  'weapon.gun.203mm': { weight: 850, firepower: 65, reload: 15, accuracy: 0.75, barrels: 1 },
  'weapon.gun.406mm.twin': { weight: 1600, firepower: 105, reload: 32, accuracy: 0.72, barrels: 2 },
  'weapon.gun.406mm.he': { weight: 1550, firepower: 96, reload: 30, accuracy: 0.70, barrels: 2 },
  'weapon.gun.460mm': { weight: 2400, firepower: 145, reload: 40, accuracy: 0.70, barrels: 1 },
  'weapon.gun.508mm.long': { weight: 3200, firepower: 185, reload: 48, accuracy: 0.68, barrels: 1 },
  'weapon.gun.610mm.long': { weight: 4200, firepower: 240, reload: 58, accuracy: 0.64, barrels: 1 },
  'weapon.gun.800mm.super': { weight: 6800, firepower: 330, reload: 78, accuracy: 0.58, barrels: 1 },
  'weapon.gun.1000mm.hyper': { weight: 9800, firepower: 420, reload: 95, accuracy: 0.52, barrels: 1 },
  'weapon.gun.rail.ultimate': { weight: 2600, firepower: 185, reload: 18, accuracy: 0.96, barrels: 1 },
  'weapon.gun.particle': { weight: 3800, firepower: 250, reload: 24, accuracy: 0.92, barrels: 1 },
  'weapon.gun.wave': { weight: 11000, firepower: 620, reload: 120, accuracy: 0.50, barrels: 1 },
  'weapon.secondary.127mm.twin': { weight: 200, firepower: 14, antiAir: 18, reload: 5, accuracy: 0.82, barrels: 2 },
  'weapon.secondary.100mm.cl': { weight: 180, firepower: 11, antiAir: 32, reload: 4, accuracy: 0.85, barrels: 2 },
  'weapon.secondary.152mm.twin': { weight: 600, firepower: 48, antiAir: 8, reload: 8, accuracy: 0.76, barrels: 2 },
  'weapon.secondary.127mm.bb': { weight: 260, firepower: 18, antiAir: 20, reload: 5, accuracy: 0.82, barrels: 2 },
  'weapon.secondary.pulse.30mm': { weight: 140, firepower: 10, antiAir: 44, reload: 0.7, accuracy: 0.92, barrels: 4 },
  'weapon.secondary.gatling.203mm': { weight: 720, firepower: 38, antiAir: 16, reload: 2.4, accuracy: 0.72, barrels: 4 },
  'weapon.secondary.vulcan.88mm': { weight: 280, firepower: 16, antiAir: 42, reload: 1.2, accuracy: 0.78, barrels: 2 },
  'weapon.secondary.127mm.rapid': { weight: 260, firepower: 20, antiAir: 24, reload: 3.8, accuracy: 0.86, barrels: 1 },
  'weapon.secondary.155mm.ags': { weight: 520, firepower: 48, antiAir: 12, reload: 5.5, accuracy: 0.88, barrels: 1 },
  'weapon.secondary.neutrino': { weight: 900, firepower: 42, antiAir: 54, reload: 2.2, accuracy: 0.95, barrels: 1 },
  'weapon.torpedo.533mm.basic': { weight: 120, firepower: 80, reload: 75, accuracy: 0.88, barrels: STARTER_TORPEDO_TUBES },
  'weapon.torpedo.610mm.dd': { weight: 200, firepower: 135, reload: 80, accuracy: 0.85, barrels: 4 },
  'weapon.torpedo.610mm.cl': { weight: 240, firepower: 145, reload: 85, accuracy: 0.84, barrels: 4 },
  'weapon.torpedo.610mm.bb': { weight: 280, firepower: 160, reload: 90, accuracy: 0.83, barrels: 4 },
  'weapon.torpedo.1000mm.oxygen': { weight: 620, firepower: 280, reload: 120, accuracy: 0.72, barrels: 2 },
  'weapon.torpedo.supersonic': { weight: 360, firepower: 150, reload: 65, accuracy: 0.94, barrels: 2 },
  'weapon.torpedo.photon': { weight: 520, firepower: 240, reload: 90, accuracy: 0.92, barrels: 2 },
  'weapon.torpedo.quantum': { weight: 700, firepower: 320, reload: 110, accuracy: 0.90, barrels: 2 },
  'weapon.aa.20mm.dd': { weight: 30, antiAir: 10, reload: 0.4, accuracy: 0.70, barrels: 1 },
  'weapon.aa.cruiser': { weight: 65, antiAir: 50, reload: 0.8, accuracy: 0.72, barrels: 2 },
  'weapon.aa.heavy': { weight: 120, antiAir: 72, reload: 1.5, accuracy: 0.75, barrels: 2 },
  'weapon.aa.sam.cl': { weight: 150, antiAir: 95, reload: 10, accuracy: 0.88, barrels: 2 },
  'weapon.aa.ciws.bb': { weight: 90, antiAir: 65, reload: 0.2, accuracy: 0.68, barrels: 2 },
  'weapon.aa.photon.ciws': { weight: 180, antiAir: 130, reload: 0.1, accuracy: 0.98, barrels: 4 },
  'weapon.aa.allround.30mm': { weight: 95, antiAir: 78, reload: 0.45, accuracy: 0.82, barrels: 4 },
  'weapon.aa.57mm.vulcan': { weight: 150, antiAir: 86, reload: 0.65, accuracy: 0.80, barrels: 2 },
  'weapon.aa.pulse-laser': { weight: 260, antiAir: 155, reload: 0.18, accuracy: 0.97, barrels: 1 },
  'weapon.missile.antiship.dd': { weight: 160, firepower: 90, reload: 30, accuracy: 0.92, barrels: 4 },
  'weapon.missile.sam.dd': { weight: 90, antiAir: 85, reload: 12, accuracy: 0.90, barrels: 4 },
  'weapon.missile.cruiser.standard': { weight: 220, firepower: 110, reload: 28, accuracy: 0.91, barrels: 4 },
  'weapon.missile.cruise.cl': { weight: 320, firepower: 150, reload: 45, accuracy: 0.88, barrels: 2 },
  'weapon.missile.battleship.longrange': { weight: 350, firepower: 160, reload: 40, accuracy: 0.88, barrels: 4 },
  'weapon.missile.antiship.bb': { weight: 300, firepower: 140, reload: 32, accuracy: 0.90, barrels: 4 },
  'weapon.missile.dimension': { weight: 520, firepower: 260, reload: 55, accuracy: 0.99, barrels: 2 },
  'weapon.missile.vls.multiwarhead': { weight: 420, firepower: 180, antiAir: 70, reload: 36, accuracy: 0.93, barrels: 4 },
  'weapon.missile.vls.special': { weight: 520, firepower: 260, reload: 52, accuracy: 0.90, barrels: 2 },
  'weapon.missile.large': { weight: 680, firepower: 300, reload: 65, accuracy: 0.86, barrels: 1 },
  'weapon.missile.rocket.20cm': { weight: 260, firepower: 88, antiAir: 18, reload: 12, accuracy: 0.66, barrels: 12 },
}

const bridgeClasses = { dd: 'destroyer', ca: 'cruiser', bb: 'battleship' } as const
const bridgeNames = { dd: '駆逐', ca: '巡洋', bb: '戦艦' }
const bridgeCountries = { jp: '日', us: '米', uk: '英', de: '独' }
const INSPIRED_BRIDGE_PARTS: HLGPartDefinition[] = bridgeModels.map(model => ({
  partId: model.partId,
  name: bridgeNames[model.hull] + (model.position === 'front' ? '前' : '後') + '艦橋（' + bridgeCountries[model.country] + '）',
  category: 'bridge',
  footprint: scaledFootprint(...model.footprint),
  weight: model.weight,
  cost: model.cost,
  allowedShipClasses: [bridgeClasses[model.hull]],
  allowedZones: ['mid', 'deck'],
  provides: model.aaControl ? { command: model.command, aaControl: model.aaControl } : { command: model.command },
}))

const INSPIRED_AUX_PARTS: HLGPartDefinition[] = [
  { partId: 'part.aux.em-barrier', name: '電磁防壁III', category: 'aux', footprint: scaledFootprint(3, 3), weight: 480, cost: 1300, allowedShipClasses: ['cruiser', 'battleship'], allowedZones: ['mid', 'internal'], requires: { power: 35 }, provides: { command: 1 } },
  { partId: 'part.aux.radio-sight', name: '電波照準儀VI', category: 'aux', footprint: scaledFootprint(2, 2), weight: 120, cost: 620, allowedShipClasses: ['destroyer', 'cruiser', 'battleship'], allowedZones: ['fore', 'mid', 'deck'], provides: { aaControl: 1, accuracyAssist: 0.08 } },
  { partId: 'part.aux.radio-jammer', name: '電波妨害装置VI', category: 'aux', footprint: scaledFootprint(2, 2), weight: 150, cost: 720, allowedShipClasses: ['destroyer', 'cruiser', 'battleship'], allowedZones: ['mid', 'deck'], requires: { power: 12 }, provides: { aaControl: 1 } },
  { partId: 'part.aux.sonar', name: '新型探信儀', category: 'aux', footprint: scaledFootprint(2, 2), weight: 110, cost: 780, allowedShipClasses: ['destroyer', 'cruiser', 'battleship'], allowedZones: ['fore', 'mid', 'internal'], provides: { command: 1 } },
  { partId: 'part.aux.fire-delay', name: '発砲遅延装置γ', category: 'aux', footprint: scaledFootprint(2, 2), weight: 130, cost: 760, allowedShipClasses: ['destroyer', 'cruiser', 'battleship'], allowedZones: ['mid', 'internal'], provides: { accuracyAssist: 0.06 } },
  { partId: 'part.aux.autoload.gamma', name: '自動装填装置γ', category: 'aux', footprint: scaledFootprint(3, 3), weight: 360, cost: 1200, allowedShipClasses: ['cruiser', 'battleship'], allowedZones: ['mid', 'aft', 'internal'], requires: { power: 28 }, provides: { command: 1 } },
  { partId: 'part.aux.damage-control', name: '自動消火装置VI', category: 'aux', footprint: scaledFootprint(2, 2), weight: 160, cost: 520, allowedShipClasses: ['destroyer', 'cruiser', 'battleship'], allowedZones: ['mid', 'internal'], provides: { command: 1 } },
  { partId: 'part.aux.flood-control', name: '応急注排水装置VI', category: 'aux', footprint: scaledFootprint(2, 2), weight: 180, cost: 560, allowedShipClasses: ['destroyer', 'cruiser', 'battleship'], allowedZones: ['mid', 'internal'], provides: { command: 1 } },
  { partId: 'part.aux.convergence', name: '収束強化装置γ', category: 'aux', footprint: scaledFootprint(3, 3), weight: 420, cost: 1600, allowedShipClasses: ['battleship'], allowedZones: ['mid', 'internal'], requires: { power: 45 }, provides: { accuracyAssist: 0.16 } },
  { partId: 'part.aux.aegis', name: '超イージスシステム', category: 'aux', footprint: scaledFootprint(3, 3), weight: 260, cost: 1800, allowedShipClasses: ['cruiser', 'battleship'], allowedZones: ['fore', 'mid', 'deck'], requires: { power: 24 }, provides: { aaControl: 4, accuracyAssist: 0.10 } },
  { partId: 'part.aux.burst-control', name: 'バースト射撃装置', category: 'aux', footprint: scaledFootprint(2, 2), weight: 220, cost: 1100, allowedShipClasses: ['cruiser', 'battleship'], allowedZones: ['mid', 'internal'], requires: { power: 18 }, provides: { accuracyAssist: 0.10 } },
  { partId: 'part.aux.ammo-magazine', name: '補助弾薬庫', category: 'aux', footprint: scaledFootprint(3, 2), weight: 520, cost: 900, allowedShipClasses: ['cruiser', 'battleship'], allowedZones: ['mid', 'aft', 'internal'] },
  { partId: 'part.aux.thruster', name: 'バウスラスター', category: 'aux', footprint: scaledFootprint(3, 2), weight: 260, cost: 850, allowedShipClasses: ['destroyer', 'cruiser', 'battleship'], allowedZones: ['fore', 'internal'], requires: { power: 22 } },
  { partId: 'part.aux.steering', name: '新型操舵装置', category: 'aux', footprint: scaledFootprint(2, 2), weight: 180, cost: 820, allowedShipClasses: ['destroyer', 'cruiser', 'battleship'], allowedZones: ['aft', 'internal'], requires: { power: 10 }, provides: { command: 1 } },
  { partId: 'part.aux.optical-camo', name: '光学迷彩装置', category: 'aux', footprint: scaledFootprint(4, 3), weight: 620, cost: 2200, allowedShipClasses: ['cruiser', 'battleship'], allowedZones: ['mid', 'internal'], requires: { power: 65 }, provides: { command: 1 } },
  { partId: 'part.aux.satellite-vision', name: '衛星視界装置', category: 'aux', footprint: scaledFootprint(3, 3), weight: 340, cost: 2000, allowedShipClasses: ['cruiser', 'battleship'], allowedZones: ['fore', 'mid', 'deck'], requires: { power: 32 }, provides: { aaControl: 2, accuracyAssist: 0.18 } },
  { partId: 'part.aux.infinite-loader', name: '無限装填装置', category: 'aux', footprint: scaledFootprint(4, 3), weight: 760, cost: 2600, allowedShipClasses: ['battleship'], allowedZones: ['mid', 'aft', 'internal'], requires: { power: 70 }, provides: { command: 2 } },
]

// Minimum housing sizes in the same units as scaledFootprint, strongest first.
// Keep standard batteries as anchors and reserve more space for high-output equipment.
const powerSizes: Record<WeaponType, [minimum: number, width: number, length: number][]> = {
  gun: [[500, 10, 8], [400, 9, 7], [300, 8, 6], [225, 7, 5], [175, 6, 4], [135, 5, 4], [80, 4, 3], [55, 3, 3]],
  secondary: [[60, 4, 3], [40, 3, 3], [25, 3, 2]],
  aa: [[125, 3, 3], [80, 3, 2]],
  torpedo: [[300, 6, 2], [200, 5, 2], [130, 4, 1]],
  missile: [[275, 5, 5], [200, 4, 4], [135, 3, 3]],
}

function expandSeries(base: HLGPartDefinition): HLGPartDefinition[] {
  const variants = equipmentSeries(base.partId)
  if (!variants.length) return [base]
  const original = variants.findIndex(variant => variant.id === base.partId)
  const name = base.name.replace(/(III|VI|γ)$/, '')
  return variants.map(({ id, mark }, index) => ({
    ...base, seriesId: base.partId, partId: id, name: base.category === 'bridge' ? name.replace('（', bridgeMark(mark) + '（') : name + mark,
    // One step saves 2% of the original model's tonnage, rounded to whole tonnes.
    weight: Math.round(base.weight * (1 + (original - index) * .02)),
  }))
}

const engineParts = engineSeries.flatMap(({ key, models }) => models.map((model, index): HLGPartDefinition => {
  const boiler = key === 'boiler'
  const size = index === 0 && (boiler || key === 'turbine') ? 3 : 4
  return {
    partId: model.partId, name: model.name, engineType: key, category: boiler ? 'boiler' : 'turbine',
    fixedRotation: key === 'turbine' ? 90 : 0,
    footprint: scaledFootprint(size, boiler ? size : size - 1),
    weight: model.weight, cost: 500 + 400 * index,
    allowedShipClasses: ['destroyer', 'cruiser', 'battleship'], allowedZones: ['mid', 'internal'],
    requires: { power: model.requiredPower, funnelCapacity: model.exhaust }, provides: { power: model.power },
  }
}))

export const HLG_PARTS: HLGPartDefinition[] = [
  ...WEAPON_SHOP.map(toWeaponPart),
  { partId: 'part.bridge.dd', name: '小型艦橋', category: 'bridge', footprint: scaledFootprint(3, 3), weight: 180, cost: 400, allowedShipClasses: ['destroyer', 'cruiser', 'battleship'], allowedZones: ['mid', 'deck'], provides: { command: 1 } },
  { partId: 'part.bridge.ca', name: '大型艦橋', category: 'bridge', footprint: scaledFootprint(4, 4), weight: 520, cost: 900, allowedShipClasses: ['cruiser', 'battleship'], allowedZones: ['mid', 'deck'], provides: { command: 2, aaControl: 1 } },
  { partId: 'part.bridge.bb', name: '戦艦艦橋', category: 'bridge', footprint: scaledFootprint(5, 5), weight: 900, cost: 1400, allowedShipClasses: ['battleship'], allowedZones: ['mid', 'deck'], provides: { command: 3, aaControl: 2 } },
  ...INSPIRED_BRIDGE_PARTS.flatMap(expandSeries),
  ...exhaustParts(scaledFootprint),
  ...engineParts,
  { partId: 'part.aux.radar', name: '射撃管制レーダー', category: 'aux', footprint: scaledFootprint(2, 2), weight: 80, cost: 350, allowedShipClasses: ['destroyer', 'cruiser', 'battleship'], allowedZones: ['fore', 'mid', 'deck'], provides: { aaControl: 1 } },
  { partId: 'part.aux.perfect-aim', name: '必中演算装置', category: 'aux', footprint: scaledFootprint(3, 2), weight: 240, cost: 1800, allowedShipClasses: ['cruiser', 'battleship'], allowedZones: ['fore', 'mid', 'deck'], provides: { command: 1, aaControl: 2, accuracyAssist: 1.0 } },
  { partId: 'part.aux.fantasy-radar', name: '超越照準レーダー', category: 'aux', footprint: scaledFootprint(3, 3), weight: 180, cost: 1200, allowedShipClasses: ['destroyer', 'cruiser', 'battleship'], allowedZones: ['fore', 'mid', 'deck'], provides: { aaControl: 3, accuracyAssist: 0.18 } },
  { partId: 'part.aux.gravity-stabilizer', name: '重力安定装置', category: 'aux', footprint: scaledFootprint(4, 3), weight: 520, cost: 1600, allowedShipClasses: ['cruiser', 'battleship'], allowedZones: ['mid', 'internal'], requires: { power: 40 }, provides: { accuracyAssist: 0.12 } },
  { partId: 'part.aux.auto-loader', name: '無限装填補助機', category: 'aux', footprint: scaledFootprint(3, 3), weight: 420, cost: 1500, allowedShipClasses: ['battleship'], allowedZones: ['mid', 'aft', 'internal'], requires: { power: 35 }, provides: { command: 1 } },
  ...INSPIRED_AUX_PARTS.flatMap(expandSeries),
  { partId: 'part.armor.bulkhead', name: '防御区画', category: 'armor', footprint: scaledFootprint(4, 3), weight: 700, cost: 500, allowedShipClasses: ['cruiser', 'battleship'], allowedZones: ['mid', 'internal'] },
]

export const HLG_PART_BY_ID: Record<string, HLGPartDefinition> = Object.fromEntries(HLG_PARTS.map(part => [part.partId, part]))

export function hlgGridSpec(hull: HullCatalogEntry): HLGGridSpec {
  const { lengthM, beamM } = designHullSize(hull.templateId)
  const lengthCells = Math.ceil(lengthM / GRID_CELL_METERS)
  const beamCells = beamM / GRID_CELL_METERS
  const cols = makeOdd(Math.max(9, Math.ceil(beamCells) + GRID_MARGIN_CELLS * 2))
  const rows = makeOdd(lengthCells + GRID_MARGIN_CELLS * 2)
  return { cols, rows, lengthCells, beamCells, centerC: Math.floor(cols / 2), topR: GRID_MARGIN_CELLS, lengthM, beamM }
}

export function defaultHLGDesign(hull: HullCatalogEntry): HLGDesign {
  const spec = hlgGridSpec(hull)
  const parts = defaultPartsForClass(hull.shipType)
  const components: HLGComponentInstance[] = []
  for (const item of parts) {
    const part = HLG_PART_BY_ID[item.partId]
    if (!part) continue
    const preferred = { c: spec.centerC, r: Math.round(spec.topR - .5 + (item.y + 1) * (spec.lengthCells - 1) / 2) }
    const rotation = part.fixedRotation ?? 0
    const cell = findNearestValidCell(hull, { ...blankDesign(hull), components }, part, preferred, rotation)
    if (!cell) continue
    components.push(makeComponent(part, cell, rotation, nextAvailableWeaponSlot(components)))
  }
  addStandardWeapons(hull, spec, components)
  return { ...blankDesign(hull), components }
}

export function cloneHLGDesign(design: HLGDesign): HLGDesign {
  return {
    ...design,
    armorPlan: { ...design.armorPlan },
    components: design.components.map(component => ({ ...component, cell: { ...component.cell } })),
  }
}

export function mainGunCount(part: HLGPartDefinition, barrels = part.barrels): number {
  return clamp(Math.round(Number.isFinite(barrels) ? barrels! : part.barrels ?? 1), 1, MAX_MAIN_GUN_BARRELS)
}

export function isTorpedoRack(part: HLGPartDefinition): boolean {
  return part.type === 'torpedo' && part.weaponFamily !== '機雷兵装' && !depthMount(part)
}

export function mountCount(part: HLGPartDefinition, barrels?: number): number {
  if (part.type === 'gun') return mainGunCount(part, barrels)
  if (!isTorpedoRack(part)) return part.barrels ?? 1
  return clamp(Math.round(Number.isFinite(barrels) ? barrels! : part.barrels ?? 1), 1, MAX_TORPEDO_TUBES)
}

export function mountedWeight(part: HLGPartDefinition, barrels?: number): number {
  if (part.type !== 'gun' && !isTorpedoRack(part)) return part.weight
  // The housing is shared. Each extra tube adds 20% of a single mount's mass.
  return Math.round(part.weight * (4 + mountCount(part, barrels)) / (4 + mountCount(part)))
}

export function slotBarrels(design: HLGDesign, part: HLGPartDefinition, slot?: number) {
  if ((part.type !== 'gun' && !isTorpedoRack(part)) || slot == null) return part.barrels
  return mountCount(part, design.components.find(c => c.weaponSlot === slot && c.partId === part.partId)?.barrels)
}

export function normalizeHLGDesign(hull: HullCatalogEntry, design: HLGDesign): HLGDesign {
  const cloned = cloneHLGDesign(design)
  for (const component of cloned.components) {
    if (component.partId === 'part.weapon.' + retiredGunId) {
      component.partId = starterGunPart
      component.barrels = starterGun.barrels
    }
    const part = HLG_PART_BY_ID[component.partId]
    if (part?.type === 'gun') component.barrels = mainGunCount(part, component.barrels)
    if (component.mountHeight !== undefined) component.mountHeight = normalizedMountHeight(component.mountHeight)
  }
  cloned.armorPlan = normalizeArmorPlan(cloned.armorPlan)
  if (cloned.gridVersion === HLG_GRID_VERSION) return restoreLayout(hull, cloned)
  const spec = hlgGridSpec(hull)
  const coordinateScale = cloned.gridVersion < 2 ? FOOTPRINT_SCALE : 1
  return restoreLayout(hull, {
    ...cloned,
    gridVersion: HLG_GRID_VERSION,
    components: cloned.components.map(component => ({
      ...component,
      cell: {
        c: clamp(Math.round(component.cell.c * coordinateScale), 0, spec.cols - 1),
        r: clamp(Math.round(component.cell.r * coordinateScale), 0, spec.rows - 1),
      },
    })),
  })
}

// Keep the component format for old saves. Auxiliary equipment occupies no cell.
function restoreLayout(hull: HullCatalogEntry, design: HLGDesign): HLGDesign {
  const spec = hlgGridSpec(hull)
  auxiliarySlots(design).forEach((item, slot) => {
    if (item) item.auxSlot = slot
  })
  const components = normalizeWeaponSlots(design.components)
  const deckStructures: ReturnType<typeof componentRect>[] = []
  const shifted = components.filter(c => {
    const part = HLG_PART_BY_ID[c.partId]
    if (part && depthMount(part)) c.rotation = placementRotation(spec, part, c.cell)
    if (part?.fixedRotation != null && c.rotation !== part.fixedRotation) {
      // A corrected footprint may overlap its neighbours. Recheck it before restoring.
      c.rotation = part.fixedRotation
      return true
    }
    if (!part || (!isMachinery(part.category) && part.category !== 'bridge')) return false
    if (!isZoneAllowed(hull, c, part) || !isPlacementInsideHull(hull, c, part)) return true
    // Preserve the first fitting structure if an old save stacks a bridge and funnel.
    if (isSharedDeckPart(part.category)) {
      const rect = componentRect(c, part)
      if (deckStructures.some(other => rectsOverlap(rect, other))) return true
      deckStructures.push(rect)
    }
    return false
  })
  if (!shifted.length) return { ...design, components }
  const fixed = components.filter(c => !shifted.includes(c))
  for (const component of shifted) {
    const part = HLG_PART_BY_ID[component.partId]!
    const cell = findNearestValidCell(hull, { ...design, components: fixed }, part, component.cell, component.rotation)
    // Keep an unplaceable part and its warning for manual repair instead of losing it.
    if (cell) {
      component.cell = cell
      fixed.push(component)
    }
  }
  return { ...design, components }
}

export const MAX_AUX_SLOTS = 8

/** Reserve saved positions first, then fill gaps in save order. Keep legacy overflow removable. */
export function auxiliarySlots(design: HLGDesign): (HLGComponentInstance | undefined)[] {
  const slots = Array<HLGComponentInstance | undefined>(MAX_AUX_SLOTS).fill(undefined)
  const pending: HLGComponentInstance[] = []
  for (const item of design.components) {
    if (HLG_PART_BY_ID[item.partId]?.category !== 'aux') continue
    const slot = item.auxSlot
    if (slot != null && Number.isInteger(slot) && slot >= 0 && slot < MAX_AUX_SLOTS && !slots[slot]) {
      slots[slot] = item
    } else {
      pending.push(item)
    }
  }
  let next = 0
  for (const item of pending) {
    while (slots[next]) next++
    slots[next++] = item
  }
  return slots
}

export function equipAuxiliary(hull: HullCatalogEntry, design: HLGDesign, part: HLGPartDefinition, auxSlot?: number): HLGDesign {
  if (part.category !== 'aux' || !part.allowedShipClasses.includes(hull.shipType)) return design
  const previous = part.seriesId && design.components.find(c => HLG_PART_BY_ID[c.partId]?.seriesId === part.seriesId)
  if (previous && (previous.partId === part.partId || auxSlot !== undefined)) return design
  const slots = auxiliarySlots(design)
  const slot = previous ? slots.indexOf(previous) : auxSlot ?? slots.indexOf(undefined)
  if (!Number.isInteger(slot) || slot < 0 || slot >= MAX_AUX_SLOTS || (!previous && slots[slot])) return design
  const components = previous
    ? design.components.map(c => c === previous ? { ...c, partId: part.partId, auxSlot: slot } : c)
    : [...design.components, { ...makeComponent(part, { c: 0, r: 0 }, 0), auxSlot: slot }]
  const next = { ...design, components }
  return calculateWeight(hull, next) <= designHullSize(hull.templateId).maxWeight ? next : design
}

export function calculateHLGStats(hull: HullCatalogEntry, design: HLGDesign): HLGStats {
  const warnings = validateHLGDesign(hull, design)
  const armor = calculateArmorStats(hull, design)
  let totalWeight = armor.weight
  let galleryPower = 0
  let totalFirepower = 0
  let totalAntiAir = 0
  let accuracySum = 0
  let weaponCount = 0
  let powerProvided = 0
  let powerRequired = 0
  let boilerPowerProvided = 0
  let turbinePowerRequired = 0
  let turbinePowerProvided = 0
  let auxPowerRequired = 0
  let smokeProvided = 0
  let smokeRequired = 0
  const systems = systemRatings(design.components)

  for (const component of design.components) {
    const part = HLG_PART_BY_ID[component.partId]
    if (!part) continue
    const section = SHIP_SHAPES[hull.templateId] === 'battleship' && gallerySection(part.partId)
    if (section) galleryPower += galleryRating(section)
    totalWeight += mountedWeight(part, component.barrels)
    const multiplier = part.type === 'gun' || isTorpedoRack(part) ? mountCount(part, component.barrels) / mountCount(part) : 1
    totalFirepower += (part.firepower ?? 0) * multiplier
    totalAntiAir += part.antiAir ?? 0
    if (part.type) {
      accuracySum += part.accuracy ?? 0.75
      weaponCount++
    }
    powerProvided += part.provides?.power ?? 0
    smokeProvided += part.provides?.smokeExhaust ?? 0
    powerRequired += part.requires?.power ?? 0
    smokeRequired += part.requires?.funnelCapacity ?? 0
    // Self-contained engines supply their own power. Count their output once.
    if (part.engineType === 'turbine') {
      turbinePowerRequired += part.requires?.power ?? 0
      turbinePowerProvided += part.provides?.power ?? 0
    } else {
      if (part.engineType) boilerPowerProvided += part.provides?.power ?? 0
      auxPowerRequired += part.requires?.power ?? 0
    }
  }

  const maxWeight = designHullSize(hull.templateId).maxWeight
  const weightRatio = Math.min(1.5, totalWeight / maxWeight)
  const propulsion = Math.max(0, powerProvided - powerRequired)
  const propulsionRatio = Math.min(1.25, propulsion / propulsionTarget(hull.shipType))
  const needsSteam = turbinePowerRequired > 0
  const hasBoiler = design.components.some(c => c.category === 'boiler')
  const hasPowerSource = hasBoiler || (!needsSteam && boilerPowerProvided > 0)
  const hasTurbine = design.components.some(c => c.category === 'turbine')
  const speed = hasPowerSource && hasTurbine
    ? Math.max(4, hull.maxSpeed * 10 * (0.42 + propulsionRatio * 0.72) * (1 - Math.min(0.45, weightRatio * 0.28)))
    : 0
  const turnRate = Math.max(0.4, hull.turnRate * 1000 * (1 - Math.min(0.55, weightRatio * 0.34)))
  const systemWarnings = [
    systems.command <= 0 ? '艦橋がありません' : null,
    smokeProvided < smokeRequired ? '排煙能力が不足しています' : null,
    !hasPowerSource ? (needsSteam ? '蒸気タービンにはボイラーが必要です' : '主缶がありません') : null,
    !hasTurbine ? '主機がありません' : null,
    totalWeight > maxWeight ? '重量超過です' : null,
  ].filter((value): value is string => !!value)

  return {
    systems,
    totalWeight,
    maxWeight,
    galleryPower,
    totalFirepower: totalFirepower + galleryPower,
    totalAntiAir: totalAntiAir + galleryPower,
    avgAccuracy: weaponCount ? accuracySum / weaponCount : 0,
    speed,
    turnRate: turnRate * (1 + systems.steering / 200),
    powerRequired,
    powerProvided,
    boilerPowerProvided,
    turbinePowerRequired,
    turbinePowerProvided,
    auxPowerRequired,
    smokeRequired,
    smokeProvided,
    command: systems.command,
    armorDefense: armor.belt.armorDefense,
    deckDefense: armor.deck.armorDefense,
    underwaterDefense: armor.belt.underwaterDefense,
    armorWeight: armor.weight,
    vitalPartRatio: armor.vitalPartRatio,
    defenseScheme: armor.defenseScheme,
    beltArmorLabel: armor.belt.label,
    deckArmorLabel: armor.deck.label,
    warnings: [...systemWarnings, ...warnings],
    canDeploy: systemWarnings.length === 0 && warnings.length === 0,
  }
}

export function validateHLGDesign(hull: HullCatalogEntry, design: HLGDesign): string[] {
  const warnings: string[] = []
  const spec = hlgGridSpec(hull)
  const placements = design.components
    .map(component => ({ component, part: HLG_PART_BY_ID[component.partId] }))
    .filter((item): item is { component: HLGComponentInstance; part: HLGPartDefinition } => !!item.part)
  const weaponSlots = new Map<number, string>()
  for (const { component, part } of placements) {
    if (!part.type) continue
    const slot = component.weaponSlot
    if (slot == null || slot < 0 || slot >= MAX_WEAPON_SLOTS) {
      warnings.push(`${part.name}の兵装スロットが不正です`)
      continue
    }
    const slotPart = weaponSlots.get(slot)
    if (slotPart && slotPart !== part.partId) warnings.push(`兵装スロット${slot + 1}に複数種類の兵装があります`)
    weaponSlots.set(slot, part.partId)
  }
  const auxiliarySeries = new Map<string, string>()
  if (placements.filter(({ part }) => part.category === 'aux').length > MAX_AUX_SLOTS) {
    warnings.push(`補助兵装は${MAX_AUX_SLOTS}基までです。超過分を外してください`)
  }
  for (const { component, part } of placements) {
    if (!part.allowedShipClasses.includes(hull.shipType)) warnings.push(`${part.name}はこの艦種に搭載できません`)
    if (part.category === 'aux') {
      if (part.seriesId) {
        // Designs saved before numbered research could carry several identical originals.
        const previous = auxiliarySeries.get(part.seriesId)
        if (previous && (previous !== part.seriesId || part.partId !== part.seriesId)) {
          warnings.push(`${part.name}と同系統の補助兵装は1基までです`)
        }
        auxiliarySeries.set(part.seriesId, part.partId)
      }
      continue
    }
    if (!isPlacementInsideHull(hull, component, part)) warnings.push(`${part.name}が船体外にはみ出しています`)
    if (!isZoneAllowed(hull, component, part)) {
      warnings.push(isMachinery(part.category) || part.category === 'bridge'
        ? `${part.name}の配置区画は船体中央部のみです`
        : `${part.name}の配置区画が不正です`)
    }
  }
  const checked = placements.filter(p => p.part.category !== 'aux').map(p => ({
    ...p, clearance: gunClearance(p.component, p.part, hull, spec),
    rect: componentRect(p.component, p.part), ring: turretRing(p.component, p.part),
  }))
  for (const [i, a] of checked.entries()) {
    if (a.part.type && a.clearance.body && !weaponFitsHull(hull, spec, a.clearance.body, a.ring)) {
      warnings.push(`${a.part.name}の${a.ring ? '砲台下部' : '台座'}が船体外にはみ出します（船体中央へ移動）`)
    }
    const depth = depthMount(a.part)
    if (depth && a.clearance.body) {
      const { c, r } = a.component.cell
      const mount = cellToMount(c, r, spec)
      const side = Math.abs(firingArcForWeapon('torpedo', mount).center) === Math.PI / 2
      if (depth === 'stern' && mount.y <= .5) warnings.push(`${a.part.name}は艦尾に配置してください`)
      else if (depth === 'rocket' && !side && !hlgCellZones(hull, a.component.cell).includes('fore')) warnings.push(`${a.part.name}は艦首か舷側に配置してください`)
      else {
        const direction = placementRotation(spec, a.part, a.component.cell)
        if (direction !== a.component.rotation) warnings.push(`${a.part.name}は投射方向に合わせて配置してください`)
        const blocker = checked.find(b => a !== b && obstructsLaunch(a.clearance.body!, direction, b.clearance, spec))
        if (blocker) warnings.push(`${a.part.name}の投射方向が${blocker.part.name}で塞がれています`)
      }
    }
    for (let j = i + 1; j < checked.length; j++) {
      const b = checked[j]
      if (!b) continue
      if (!componentsBlockEachOther(a.component, b.component)) {
        const [gun, machine] = a.ring ? [a, b] : [b, a]
        if (gun.ring && rectsOverlap(gun.ring, machine.rect)) {
          warnings.push(`${gun.part.name}の旋回部が${machine.part.name}と干渉しています（位置を変更）`)
        }
        continue
      }
      if (barrelsInterfere(a.clearance, b.clearance)) {
        warnings.push(`${a.part.name}と${b.part.name}の砲身・発射管が干渉しています（砲台高・向き・位置を変更）`)
      }
      if (rectsOverlap(a.rect, b.rect) || bodiesInterfere(a.clearance, b.clearance)) {
        warnings.push(`${a.part.name}と${b.part.name}が重なっています`)
      }
    }
  }
  return [...new Set(warnings)]
}

export function canPlaceHLGPart(...args: Parameters<typeof placementIssue>): boolean {
  return placementIssue(...args) === undefined
}

// Hull sections are symmetric and footprints have odd widths. The outer edge
// of a pair straddling the centreline sits one full part width from the centre.
function fitsParallelPair(hull: HullCatalogEntry, component: HLGComponentInstance, part: HLGPartDefinition) {
  const rect = componentRect(component, part)
  const c = hlgGridSpec(hull).centerC + rect.w
  for (let r = rect.top; r < rect.top + rect.h; r++) {
    if (!hlgCellIsInsideHull(hull, { c, r })) return false
  }
  return true
}

export function placementIssue(hull: HullCatalogEntry, design: HLGDesign, part: HLGPartDefinition, cell: HLGCell, rotation: HLGRotation, weaponSlot?: number, mountHeight = 0, barrels = slotBarrels(design, part, weaponSlot)): string | undefined {
  if (part.category === 'aux') return '補助兵装は専用スロットに装備してください'
  const component = { ...makeComponent(part, cell, rotation, weaponSlot), mountHeight, barrels }
  const temp = { ...design, components: [...design.components, component] }
  const issue = validateHLGDesign(hull, temp)[0]
  if (issue) return issue
  if (part.type && cell.c !== hlgGridSpec(hull).centerC && !fitsParallelPair(hull, component, part)) {
    return `${part.name}を横に2基並べる幅がないため、中心線上に配置してください`
  }
  if (calculateWeight(hull, temp) > designHullSize(hull.templateId).maxWeight) return '重量が上限を超えます'
}

export function hlgDesignToLoadout(hull: HullCatalogEntry, design: HLGDesign): WeaponTemplate[] {
  const spec = hlgGridSpec(hull)
  const slots = weaponSlotGroups(design)
  return slots.flatMap(group => {
    const first = group.components[0]
    const part = HLG_PART_BY_ID[group.partId]
    if (!first || !part?.type) return []
    const type = part.type
    const mounts = group.components.map(component => {
      const mount = cellToMount(component.cell.c, component.cell.r, spec)
      return {
        instanceId: component.instanceId,
        mount,
        firingArc: firingArcForWeapon(type, mount),
        barrels: component.barrels ?? part.barrels,
        mountHeight: normalizedMountHeight(component.mountHeight),
      }
    })
    return [{
      id: part.partId.replace('part.weapon.', ''),
      name: `S${group.slot + 1} ${part.name}`,
      type: part.type,
      ammo: (part.ammo ?? 100) * Math.max(1, mounts.length),
      barrels: first.barrels ?? part.barrels,
      mount: mounts[0]?.mount,
      firingArc: mounts[0]?.firingArc,
      mounts,
      instanceId: `slot.${group.slot}`,
    }]
  })
}

export function previewWeaponsFromHLG(hull: HullCatalogEntry, design: HLGDesign): DesignedWeapon[] {
  const spec = hlgGridSpec(hull)
  return design.components.flatMap(component => {
    const part = HLG_PART_BY_ID[component.partId]
    if (!part?.type) return []
    return [previewWeapon(component, part, spec)]
  })
}

export function designLayoutFromHLG(hull: HullCatalogEntry, design: HLGDesign): ShipDesignLayout {
  const spec = hlgGridSpec(hull)
  return {
    weapons: previewWeaponsFromHLG(hull, design),
    structures: design.components.flatMap(component => {
      const part = HLG_PART_BY_ID[component.partId]
      if (!part || component.category === 'weapon') return []
      return [{
        instanceId: component.instanceId, partId: part.partId, name: part.name,
        category: component.category, mount: part.category === 'aux' ? { x: 0, y: 0 } : cellToMount(component.cell.c, component.cell.r, spec),
        rotation: component.rotation,
        footprint: { length: part.footprint.h / spec.lengthCells, beam: part.footprint.w / spec.beamCells },
        internal: part.category === 'aux' || part.category === 'boiler' || part.category === 'turbine' || part.category === 'armor' || part.allowedZones.includes('internal'),
      }]
    }),
  }
}

export function depthMount(part: HLGPartDefinition) {
  if (part.type !== 'torpedo') return
  const id = part.partId.replace('part.weapon.', '')
  if (isDepthCharge(id)) return id === 'weapon.torpedo.asw.depth' ? 'rocket' : 'stern'
}

// Use the same longitudinal origin as the mount exported to combat.
export function placementRotation(spec: HLGGridSpec, part: HLGPartDefinition, cell: HLGCell, fallback: HLGRotation = 0): HLGRotation {
  if (!part.type) return part.fixedRotation ?? fallback
  const mount = cellToMount(cell.c, cell.r, spec)
  if (depthMount(part)) {
    const bearing = firingArcForWeapon(part.type, mount).center
    if (Math.abs(bearing) === Math.PI / 2) return bearing > 0 ? 90 : 270
    return bearing === 0 ? 0 : 180
  }
  const aft = mount.y > 0
  // Metric torpedo tubes are modelled across the deck at zero degrees.
  if (isMetricLauncher(part.partId.replace('part.weapon.', ''))) return aft ? 270 : 90
  return aft ? 180 : 0
}

function addStandardWeapons(hull: HullCatalogEntry, spec: HLGGridSpec, components: HLGComponentInstance[]): void {
  // Reserve space for large launchers before fitting the smaller AA batteries.
  const start = components.length
  const slots = [...getDefaultLoadout(hull.shipType).entries()]
  slots.sort(([, a], [, b]) => Number(a.type === 'aa') - Number(b.type === 'aa'))
  for (const [slot, weapon] of slots) {
    const part = HLG_PART_BY_ID[`part.weapon.${weapon.id}`]
    if (!part) throw new Error(`Unknown standard weapon: ${weapon.id}`)
    for (const entry of weapon.mounts ?? []) {
      const mount = entry.mount
      if (!mount) throw new Error(`Missing standard mount: ${weapon.id}`)
      const preferred = { c: Math.round(spec.centerC + mount.x * spec.beamCells / 2), r: Math.round(spec.topR - .5 + (mount.y + 1) * (spec.lengthCells - 1) / 2) }
      const cell = findNearestValidCell(hull, { ...blankDesign(hull), components }, part, preferred, undefined, slot, entry.mountHeight, entry.barrels)
      if (!cell) throw new Error(`Standard armament does not fit ${hull.templateId}: ${part.name}`)
      components.push({ ...makeComponent(part, cell, placementRotation(spec, part, cell), slot), barrels: entry.barrels, mountHeight: entry.mountHeight })
    }
  }
  components.push(...components.splice(start).sort((a, b) => a.weaponSlot! - b.weaponSlot!))
}

export function towerMountFromHLG(hull: HullCatalogEntry, design: HLGDesign): { x: number; y: number } {
  const spec = hlgGridSpec(hull)
  const bridge = design.components.find(component => component.category === 'bridge')
  if (!bridge) return { x: 0, y: hull.shipType === 'destroyer' ? -0.25 : 0.05 }
  return cellToMount(bridge.cell.c, bridge.cell.r, spec)
}

export function rotateFootprint(footprint: HLGFootprint, rotation: HLGRotation): HLGFootprint {
  return rotation === 90 || rotation === 270 ? { w: footprint.h, h: footprint.w } : footprint
}

export function hlgCellIsInsideHull(hull: HullCatalogEntry, cell: HLGCell): boolean {
  const spec = hlgGridSpec(hull)
  const nx = (cell.c + 0.5 - (spec.centerC + 0.5)) / (spec.beamCells / 2)
  const ny = ((cell.r + 0.5 - spec.topR) / Math.max(1, spec.lengthCells - 1)) * 2 - 1
  if (ny < -1 || ny > 1) return false
  return Math.abs(nx) <= hlgHullHalfWidth(ny, hull.shipType)
}

export function hlgCellZones(hull: HullCatalogEntry, cell: HLGCell): HLGZone[] {
  const spec = hlgGridSpec(hull)
  const nx = (cell.c + 0.5 - (spec.centerC + 0.5)) / (spec.beamCells / 2)
  const ny = ((cell.r + 0.5 - spec.topR) / Math.max(1, spec.lengthCells - 1)) * 2 - 1
  const lengthZone: HLGZone = ny < -0.38 ? 'fore' : ny > 0.38 ? 'aft' : 'mid'
  return [lengthZone, Math.abs(nx) > 0.58 ? 'side' : 'deck', 'internal']
}

export function componentRect(component: HLGComponentInstance, part: HLGPartDefinition): { left: number; top: number; w: number; h: number } {
  const footprint = rotateFootprint(part.footprint, part.fixedRotation ?? component.rotation)
  return {
    left: component.cell.c + 0.5 - footprint.w / 2,
    top: component.cell.r + 0.5 - footprint.h / 2,
    w: footprint.w,
    h: footprint.h,
  }
}

/** The below-deck ring stays centred on the pivot even on a raised or turned mount. */
export function turretRing(component: HLGComponentInstance, part: HLGPartDefinition) {
  if (part.type !== 'gun' && part.type !== 'secondary') return null
  const size = Math.min(part.footprint.w, part.footprint.h)
  return { left: component.cell.c + .5 - size / 2, top: component.cell.r + .5 - size / 2, w: size, h: size }
}

export function makeComponent(part: HLGPartDefinition, cell: HLGCell, rotation: HLGRotation, weaponSlot?: number): HLGComponentInstance {
  return {
    instanceId: `${part.partId}.${Date.now().toString(36)}.${Math.random().toString(36).slice(2, 7)}`,
    partId: part.partId,
    category: part.category,
    cell,
    rotation: part.fixedRotation ?? rotation,
    barrels: part.barrels,
    weaponSlot: part.type ? clamp(Math.round(weaponSlot ?? 0), 0, MAX_WEAPON_SLOTS - 1) : undefined,
  }
}

export function migrateLegacyDesignerState(hull: HullCatalogEntry, legacy: unknown): HLGDesign {
  const design = defaultHLGDesign(hull)
  if (!legacy || typeof legacy !== 'object') return design
  const record = legacy as { design?: Record<string, string | { weaponId?: string; barrels?: number }>; layout?: { slotCells?: Record<string, HLGCell> } }
  for (const [index, slot] of hull.slots.entries()) {
    const entry = record.design?.[slot.id]
    const weaponId = typeof entry === 'string' ? entry : entry?.weaponId
    if (!weaponId) continue
    const part = HLG_PART_BY_ID[weaponId === retiredGunId ? starterGunPart : 'part.weapon.' + weaponId]
    if (!part) continue
    const preferred = record.layout?.slotCells?.[slot.id] ?? legacySlotToCell(hull, slot.x, slot.y)
    // An explicit legacy choice replaces its slot, even when all preset slots are full.
    const remaining = design.components.filter(component => component.weaponSlot !== index)
    const barrels = weaponId !== retiredGunId && typeof entry === 'object' ? entry.barrels ?? part.barrels : part.barrels
    const rotation = depthMount(part) ? undefined : 0
    const cell = findNearestValidCell(hull, { ...design, components: remaining }, part, preferred, rotation, index, 0, barrels)
    if (!cell) continue
    design.components = [...remaining, { ...makeComponent(part, cell, rotation ?? placementRotation(hlgGridSpec(hull), part, cell), index), barrels }]
  }
  return design
}

function toWeaponPart(weapon: (typeof WEAPON_SHOP)[number]): HLGPartDefinition {
  const spec = specifications.get(weapon.id)
  const power = spec ? Math.round((spec.config.damageMin + spec.config.damageMax) / 2) : 0
  const meta = spec ? {
    weight: spec.weight, reload: spec.config.cooldown / TICKS_PER_SECOND,
    accuracy: spec.trace ? .99 : .78, barrels: spec.barrels,
    firepower: spec.type === 'aa' ? undefined : power,
    antiAir: spec.type === 'aa' ? power : undefined,
  } : WEAPON_META[weapon.id] ?? { weight: Math.max(60, Math.round(weapon.cost * 0.42)), reload: defaultReloadForType(weapon.type), accuracy: 0.75, barrels: defaultBarrelsForType(weapon.type) }
  return {
    partId: `part.weapon.${weapon.id}`,
    name: weapon.name,
    weaponFamily: weapon.family,
    weaponDescription: weapon.desc,
    category: 'weapon',
    type: weapon.type,
    footprint: weaponFootprintFor(weapon.id, weapon.type, meta.firepower ?? meta.antiAir ?? 0),
    weight: meta.weight,
    cost: weapon.cost,
    allowedShipClasses: shipClassesForWeapon(weapon.id),
    allowedZones: zonesForWeapon(weapon.type),
    barrels: meta.barrels,
    ammo: weapon.ammo * PLAYER_AMMO_MULTIPLIER,
    firepower: meta.firepower ? meta.firepower * meta.barrels : undefined,
    antiAir: meta.antiAir ? meta.antiAir * meta.barrels : undefined,
    reload: meta.reload,
    accuracy: meta.accuracy,
  }
}

function weaponFootprintFor(id: string, type: WeaponType, power: number): HLGFootprint {
  // The narrow bow track anchors a rocket mount on its centre cell. Its full
  // 3D platform must still fit the actual deck and clear neighbouring equipment.
  if (isDepthCharge(id)) return { w: id === 'weapon.torpedo.asw.depth' ? 1 : 3, h: 3 }
  const base = physicalFootprint(id, type)
  const tier = powerSizes[type].find(([minimum]) => power >= minimum)
  if (!tier) return base
  const minimum = scaledFootprint(tier[1], tier[2])
  return { w: Math.max(base.w, minimum.w), h: Math.max(base.h, minimum.h) }
}

function physicalFootprint(id: string, type: WeaponType): HLGFootprint {
  if (type === 'gun') {
    if (isDebugBattery(id)) return scaledFootprint(5, 4)
    const caliber = specifications.get(id)?.profile?.caliber
    if (caliber) return scaledFootprint(Math.max(2, Math.ceil(caliber / 120)), Math.max(2, Math.ceil(caliber / 190)))
    if (id.includes('wave')) return scaledFootprint(9, 5)
    if (id.includes('1000mm')) return scaledFootprint(8, 5)
    if (id.includes('800mm')) return scaledFootprint(7, 5)
    if (id.includes('610mm')) return scaledFootprint(6, 4)
    if (id.includes('508mm') || id.includes('particle')) return scaledFootprint(5, 4)
    if (id.includes('rail')) return scaledFootprint(5, 2)
    if (id.includes('460mm')) return scaledFootprint(5, 4)
    if (id.includes('406mm')) return scaledFootprint(4, 3)
    if (id.includes('203mm')) return scaledFootprint(3, 3)
    if (id.includes('152mm')) return scaledFootprint(3, 2)
    return scaledFootprint(2, 2)
  }
  if (type === 'secondary') return id.includes('203mm') || id.includes('neutrino') ? scaledFootprint(3, 2) : id.includes('152mm') || id.includes('155mm') ? scaledFootprint(3, 2) : id.includes('pulse') ? scaledFootprint(2, 2) : scaledFootprint(2, 1)
  if (type === 'torpedo') return id.includes('1000mm') || id.includes('quantum') || id.includes('photon') ? scaledFootprint(5, 1) : id.includes('610mm') ? scaledFootprint(4, 1) : scaledFootprint(3, 1)
  if (type === 'missile') return id.includes('large') || id.includes('dimension') ? scaledFootprint(4, 4) : id.includes('multiwarhead') || id.includes('special') || id.includes('longrange') || id.includes('cruise') ? scaledFootprint(3, 3) : id.includes('rocket') ? scaledFootprint(3, 2) : scaledFootprint(2, 2)
  if (type === 'aa') return id.includes('ciws') || id.includes('20mm') || id.includes('allround') ? scaledFootprint(1, 1) : scaledFootprint(2, 2)
  return scaledFootprint(2, 2)
}

function zonesForWeapon(type: WeaponType): HLGZone[] {
  if (type === 'torpedo' || type === 'secondary') return ['fore', 'mid', 'aft', 'deck', 'side']
  if (type === 'aa' || type === 'missile') return ['fore', 'mid', 'aft', 'deck']
  return ['fore', 'mid', 'aft', 'deck']
}

function shipClassesForWeapon(id: string): PlayerShipType[] {
  const spec = specifications.get(id)
  if (isDebugBattery(id) || (spec && spec.weight >= 1000)) return ['battleship']
  if (spec && spec.weight >= 370) return ['cruiser', 'battleship']
  if (id.includes('.bb') || id.includes('406mm') || id.includes('460mm') || id.includes('508mm') || id.includes('610mm.long') || id.includes('800mm') || id.includes('1000mm') || id.includes('wave') || id.includes('particle') || id.includes('rail') || id.includes('dimension') || id.includes('battleship')) return ['battleship']
  if (id.includes('.cl') || id.includes('cruiser') || id.includes('203mm') || id.includes('155mm') || id.includes('large') || id.includes('multiwarhead') || id.includes('special') || id.includes('neutrino')) return ['cruiser', 'battleship']
  return ['destroyer', 'cruiser', 'battleship']
}

function defaultPartsForClass(shipClass: PlayerShipType): Array<{ partId: string; y: number }> {
  return [
    { partId: 'part.bridge.dd', y: shipClass === 'battleship' ? -.035 : -.12 },
    { partId: 'part.funnel.small', y: shipClass === 'destroyer' ? -.05 : shipClass === 'battleship' ? .235 : .15 },
    { partId: 'part.boiler.light', y: .13 },
    { partId: 'part.turbine.light', y: .30 },
  ]
}

export function findNearestValidCell(hull: HullCatalogEntry, design: HLGDesign, part: HLGPartDefinition, preferred: HLGCell, rotation?: HLGRotation, weaponSlot = nextAvailableWeaponSlot(design.components), mountHeight = 0, barrels = slotBarrels(design, part, weaponSlot)): HLGCell | null {
  const spec = hlgGridSpec(hull)
  if (part.category === 'aux') return null
  const clamped = { c: clamp(preferred.c, 0, spec.cols - 1), r: clamp(preferred.r, 0, spec.rows - 1) }
  const candidates: HLGCell[] = []
  // Saved machinery can be farther than the normal search radius from midships.
  const machinery = isMachinery(part.category) || part.category === 'bridge'
  const radius = machinery ? spec.rows : 24
  for (let r = Math.max(0, clamped.r - radius); r <= Math.min(spec.rows - 1, clamped.r + radius); r++) {
    if (machinery && !hlgCellZones(hull, { c: spec.centerC, r }).includes('mid')) continue
    for (let c = Math.max(0, clamped.c - 24); c <= Math.min(spec.cols - 1, clamped.c + 24); c++) {
      candidates.push({ c, r })
    }
  }
  const distance = (cell: HLGCell) => (cell.r - clamped.r) ** 2 + (cell.c - clamped.c) ** 2
  candidates.sort((a, b) => distance(a) - distance(b))
  return candidates.find(cell => canPlaceHLGPart(hull, design, part, cell, rotation ?? placementRotation(spec, part, cell), weaponSlot, mountHeight, barrels)) ?? null
}

export function blankDesign(hull: HullCatalogEntry): HLGDesign {
  return {
    hullTemplateId: hull.templateId,
    shipClass: hull.shipType,
    gridVersion: HLG_GRID_VERSION,
    armorPlan: { belt: 0, deck: 0, bulkhead: 0 },
    components: [],
  }
}

function normalizeWeaponSlots(components: HLGComponentInstance[]): HLGComponentInstance[] {
  const slotParts = new Map<number, string>()
  const tubes = new Map<number, number>()
  const next = components.map(component => {
    const part = HLG_PART_BY_ID[component.partId]
    if (!part?.type) return { ...component, weaponSlot: undefined }
    const requested = Number.isInteger(component.weaponSlot) ? component.weaponSlot : undefined
    const canKeep = requested != null
      && requested >= 0
      && requested < MAX_WEAPON_SLOTS
      && (!slotParts.has(requested) || slotParts.get(requested) === part.partId)
    const slot = canKeep ? requested : firstCompatibleWeaponSlot(slotParts, part.partId)
    slotParts.set(slot, part.partId)
    // Old additions sometimes mixed four tubes with three in one slot.
    // Prefer the smaller rack to avoid enlarging the footprint on load.
    if (isTorpedoRack(part)) tubes.set(slot, Math.min(tubes.get(slot) ?? MAX_TORPEDO_TUBES, mountCount(part, component.barrels)))
    return { ...component, weaponSlot: slot }
  })
  for (const component of next) {
    if (component.weaponSlot == null) continue
    const count = tubes.get(component.weaponSlot)
    if (count != null && slotParts.get(component.weaponSlot) === component.partId) component.barrels = count
  }
  return next
}

function firstCompatibleWeaponSlot(slotParts: Map<number, string>, partId: string): number {
  for (let slot = 0; slot < MAX_WEAPON_SLOTS; slot++) {
    const slotPart = slotParts.get(slot)
    if (!slotPart || slotPart === partId) return slot
  }
  return MAX_WEAPON_SLOTS - 1
}

function nextAvailableWeaponSlot(components: HLGComponentInstance[]): number | undefined {
  const used = new Set(components.flatMap(component => component.weaponSlot == null ? [] : [component.weaponSlot]))
  for (let slot = 0; slot < MAX_WEAPON_SLOTS; slot++) {
    if (!used.has(slot)) return slot
  }
  return undefined
}

function weaponSlotGroups(design: HLGDesign): Array<{ slot: number; partId: string; components: HLGComponentInstance[] }> {
  const groups = new Map<number, { slot: number; partId: string; components: HLGComponentInstance[] }>()
  for (const component of normalizeWeaponSlots(design.components)) {
    const part = HLG_PART_BY_ID[component.partId]
    if (!part?.type || component.weaponSlot == null) continue
    const existing = groups.get(component.weaponSlot)
    if (existing) {
      if (existing.partId === part.partId) existing.components.push(component)
      continue
    }
    groups.set(component.weaponSlot, { slot: component.weaponSlot, partId: part.partId, components: [component] })
  }
  return [...groups.values()].sort((a, b) => a.slot - b.slot).slice(0, MAX_WEAPON_SLOTS)
}

function scaledFootprint(w: number, h: number): HLGFootprint {
  return { w: w * FOOTPRINT_SCALE - 1, h: h * FOOTPRINT_SCALE - 1 }
}

function isPlacementInsideHull(hull: HullCatalogEntry, component: HLGComponentInstance, part: HLGPartDefinition): boolean {
  const rect = componentRect(component, part)
  for (let r = Math.floor(rect.top); r < Math.ceil(rect.top + rect.h); r++) {
    for (let c = Math.floor(rect.left); c < Math.ceil(rect.left + rect.w); c++) {
      if (!hlgCellIsInsideHull(hull, { c, r })) return false
    }
  }
  return true
}

function isZoneAllowed(hull: HullCatalogEntry, component: HLGComponentInstance, part: HLGPartDefinition): boolean {
  const rect = componentRect(component, part)
  const hasLengthLimit = part.allowedZones.some(zone => zone === 'fore' || zone === 'mid' || zone === 'aft')
  for (let r = Math.floor(rect.top); r < Math.ceil(rect.top + rect.h); r++) {
    for (let c = Math.floor(rect.left); c < Math.ceil(rect.left + rect.w); c++) {
      const zones = hlgCellZones(hull, { c, r })
      if (hasLengthLimit && !zones.some(zone => (zone === 'fore' || zone === 'mid' || zone === 'aft') && part.allowedZones.includes(zone))) return false
      if (!zones.some(zone => part.allowedZones.includes(zone))) return false
    }
  }
  return true
}

function calculateWeight(hull: HullCatalogEntry, design: HLGDesign): number {
  return calculateArmorStats(hull, design).weight + design.components.reduce((sum, component) => {
    const part = HLG_PART_BY_ID[component.partId]
    return sum + (part ? mountedWeight(part, component.barrels) : 0)
  }, 0)
}

function calculateArmorStats(hull: HullCatalogEntry | null, design: HLGDesign): {
  belt: ArmorDefenseOption
  deck: ArmorDefenseOption
  vitalPartRatio: number
  defenseScheme: HLGStats['defenseScheme']
  weight: number
} {
  const belt = armorOptionFor(design.armorPlan.belt)
  const deck = armorOptionFor(design.armorPlan.deck)
  const vitalPartRatio = hull ? calculateVitalPartRatio(hull, design) : 54
  const defenseScheme: HLGStats['defenseScheme'] = vitalPartRatio < 54 ? '集中防御' : '完全防御'
  const vpWeightRatio = Math.max(0, Math.min(1, vitalPartRatio / 100))
  const beltWeight = belt.weightAtFullVp * vpWeightRatio * 0.72
  const deckWeight = deck.weightAtFullVp * vpWeightRatio * 0.46
  const bulkheadWeight = Math.max(0, design.armorPlan.bulkhead || 0) * 80 * vpWeightRatio
  return {
    belt,
    deck,
    vitalPartRatio,
    defenseScheme,
    weight: Math.round(beltWeight + deckWeight + bulkheadWeight),
  }
}

export function calculateVitalPartRatio(hull: HullCatalogEntry, design: HLGDesign): number {
  const spec = hlgGridSpec(hull)
  const vitalRects = design.components.flatMap(component => {
    const part = HLG_PART_BY_ID[component.partId]
    if (!part || !isVitalPart(part)) return []
    return [componentRect(component, part)]
  })
  if (vitalRects.length === 0) return 0
  const fore = Math.min(...vitalRects.map(rect => rect.top))
  const aft = Math.max(...vitalRects.map(rect => rect.top + rect.h))
  return Math.max(0, Math.min(100, ((aft - fore) / Math.max(1, spec.lengthCells)) * 100))
}

function isVitalPart(part: HLGPartDefinition): boolean {
  if (part.type === 'aa') return false
  if (part.type) return true
  return part.category === 'bridge' || part.category === 'funnel' || part.category === 'boiler' || part.category === 'turbine'
}

function armorOptionFor(value: number | ArmorDefenseKey): ArmorDefenseOption {
  if (typeof value === 'string') return ARMOR_OPTION_BY_KEY[value] ?? ARMOR_OPTION_BY_KEY.none
  if (value <= 0) return ARMOR_OPTION_BY_KEY.none
  if (value <= 3) return ARMOR_OPTION_BY_KEY['10cm']
  if (value <= 6) return ARMOR_OPTION_BY_KEY['12cm']
  if (value <= 8) return ARMOR_OPTION_BY_KEY['14cm']
  if (value <= 10) return ARMOR_OPTION_BY_KEY['15cm']
  if (value <= 15) return ARMOR_OPTION_BY_KEY['20cm']
  if (value <= 20) return ARMOR_OPTION_BY_KEY['25cm']
  if (value <= 25) return ARMOR_OPTION_BY_KEY['31cm']
  if (value <= 30) return ARMOR_OPTION_BY_KEY['36cm']
  if (value <= 38) return ARMOR_OPTION_BY_KEY['38cm']
  if (value <= 47) return ARMOR_OPTION_BY_KEY['41cm']
  if (value <= 58) return ARMOR_OPTION_BY_KEY['43cm']
  if (value <= 70) return ARMOR_OPTION_BY_KEY['46cm']
  if (value <= 77) return ARMOR_OPTION_BY_KEY['51cm']
  if (value <= 83) return ARMOR_OPTION_BY_KEY['56cm']
  return ARMOR_OPTION_BY_KEY['61cm']
}

function normalizeArmorPlan(armorPlan: HLGDesign['armorPlan']): HLGDesign['armorPlan'] {
  return {
    belt: armorOptionFor(armorPlan.belt).key,
    deck: armorOptionFor(armorPlan.deck).key,
    bulkhead: armorPlan.bulkhead ?? 0,
  }
}

export function hlgHullHalfWidth(ny: number, shipClass: PlayerShipType): number {
  const fine = shipClass === 'destroyer' ? 0.82 : shipClass === 'cruiser' ? 0.92 : 1
  if (ny < -0.84) return Math.max(0.02, (ny + 1) / 0.16 * 0.34 * fine)
  if (ny < -0.48) return (0.34 + (ny + 0.84) / 0.36 * 0.66) * fine
  if (ny < 0.54) return (1.0 - Math.abs(ny - 0.02) * 0.06) * fine
  if (ny < 0.86) return (0.94 - (ny - 0.54) / 0.32 * 0.24) * fine
  return (0.70 - (ny - 0.86) / 0.14 * 0.20) * fine
}

function defaultBarrelsForType(type: WeaponType): number {
  if (type === 'torpedo' || type === 'missile') return 4
  if (type === 'aa' || type === 'secondary') return 2
  return 1
}

function defaultReloadForType(type: WeaponType): number {
  if (type === 'aa') return 0.8
  if (type === 'secondary') return 6
  if (type === 'torpedo') return 75
  if (type === 'missile') return 25
  return 10
}

function propulsionTarget(shipClass: PlayerShipType): number {
  return shipClass === 'destroyer' ? 70 : shipClass === 'cruiser' ? 130 : 190
}

function rectsOverlap(a: { left: number; top: number; w: number; h: number }, b: { left: number; top: number; w: number; h: number }): boolean {
  return a.left < b.left + b.w && a.left + a.w > b.left && a.top < b.top + b.h && a.top + a.h > b.top
}

function componentsBlockEachOther(a: HLGComponentInstance, b: HLGComponentInstance): boolean {
  return componentLayer(a) === componentLayer(b)
}

function componentLayer(component: HLGComponentInstance): 'internal' | 'deck' {
  return component.category === 'boiler' || component.category === 'turbine' ? 'internal' : 'deck'
}

function legacySlotToCell(hull: HullCatalogEntry, x: number, y: number): HLGCell {
  const spec = hlgGridSpec(hull)
  return {
    c: Math.round(spec.centerC + x * (spec.beamCells / 2) * 0.92),
    r: Math.round(spec.topR + ((y + 1) / 2) * (spec.lengthCells - 1)),
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function makeOdd(value: number): number {
  return value % 2 === 0 ? value + 1 : value
}
