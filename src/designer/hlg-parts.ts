import { gallerySection } from '../game/data/yamato-aa'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { bridgeShape } from '../game/data/bridge-shape'
import { LIGHT_CRUISER_ID, STARTER_TORPEDO_TUBES, standardTorpedoReloadSeconds as torpedoReload } from '../game/data/default-armament'
import { engineSeries } from '../game/data/propulsion'
import { funnelShape } from '../game/data/funnel-shape'
import { allowsSmallFunnel, exhaustParts } from '../game/data/exhaust'
import { bridgeModels, equipmentSeries, bridgeMark } from '../game/data/equipment-series'
import { specifications } from '../game/data/extended-weapons'
import { isDebugBattery } from '../game/data/debug-batteries'
import { TICKS_PER_SECOND } from '../game/simulation/ticker'
import { getWeaponConfig } from '../game/simulation/weapon-strategies'
import type { PlayerShipType } from '../game/data/masterdata'
import type { WeaponType } from '../game/simulation/types'
import { WEAPON_SHOP } from '../game/data/weapon-shop'
import { isDepthCharge } from '../game/simulation/depth-charge'
import { PLAYER_AMMO_MULTIPLIER } from '../game/data/weapon-catalog'
import type { HLGPartDefinition, HLGFootprint } from './hlg-types'

export const FOOTPRINT_SCALE = 2

const WEAPON_META: Record<string, { weight: number; firepower?: number; antiAir?: number; reload?: number; accuracy: number; barrels: number }> = {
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
  'weapon.torpedo.533mm.basic': { weight: 120, firepower: 80, reload: torpedoReload.basic533, accuracy: 0.88, barrels: STARTER_TORPEDO_TUBES },
  'weapon.torpedo.610mm.dd': { weight: 200, firepower: 135, reload: torpedoReload.destroyer610, accuracy: 0.85, barrels: 4 },
  'weapon.torpedo.610mm.cl': { weight: 240, firepower: 145, reload: torpedoReload.cruiser610, accuracy: 0.84, barrels: 4 },
  'weapon.torpedo.610mm.bb': { weight: 280, firepower: 160, reload: torpedoReload.battleship610, accuracy: 0.83, barrels: 4 },
  'weapon.torpedo.1000mm.oxygen': { weight: 620, firepower: 280, reload: 120, accuracy: 0.72, barrels: 2 },
  'weapon.torpedo.supersonic': { weight: 360, firepower: 150, reload: 65, accuracy: 0.94, barrels: 2 },
  'weapon.torpedo.photon': { weight: 520, firepower: 240, reload: 90, accuracy: 0.92, barrels: 2 },
  'weapon.torpedo.quantum': { weight: 700, firepower: 320, reload: 110, accuracy: 0.90, barrels: 2 },
  'weapon.aa.20mm.dd': { weight: 30, antiAir: 10, reload: 0.4, accuracy: 0.70, barrels: 1 },
  'weapon.aa.cruiser': { weight: 65, antiAir: 50, reload: 0.8, accuracy: 0.72, barrels: 2 },
  'weapon.aa.heavy': { weight: 120, antiAir: 72, reload: 1.5, accuracy: 0.75, barrels: 2 },
  'weapon.aa.sam.cl': { weight: 150, antiAir: 95, accuracy: 0.88, barrels: 2 },
  'weapon.aa.ciws.bb': { weight: 90, antiAir: 65, reload: 0.2, accuracy: 0.68, barrels: 2 },
  'weapon.aa.photon.ciws': { weight: 180, antiAir: 130, reload: 0.1, accuracy: 0.98, barrels: 4 },
  'weapon.aa.allround.30mm': { weight: 95, antiAir: 78, reload: 0.45, accuracy: 0.82, barrels: 4 },
  'weapon.aa.57mm.vulcan': { weight: 150, antiAir: 86, reload: 0.65, accuracy: 0.80, barrels: 2 },
  'weapon.aa.pulse-laser': { weight: 260, antiAir: 155, reload: 0.18, accuracy: 0.97, barrels: 1 },
  'weapon.missile.antiship.dd': { weight: 160, firepower: 90, accuracy: 0.92, barrels: 4 },
  'weapon.missile.sam.dd': { weight: 90, antiAir: 85, accuracy: 0.90, barrels: 4 },
  'weapon.missile.cruiser.standard': { weight: 220, firepower: 110, accuracy: 0.91, barrels: 4 },
  'weapon.missile.cruise.cl': { weight: 320, firepower: 150, accuracy: 0.88, barrels: 2 },
  'weapon.missile.battleship.longrange': { weight: 350, firepower: 160, accuracy: 0.88, barrels: 4 },
  'weapon.missile.antiship.bb': { weight: 300, firepower: 140, accuracy: 0.90, barrels: 4 },
  'weapon.missile.dimension': { weight: 520, firepower: 260, accuracy: 0.99, barrels: 2 },
  'weapon.missile.vls.multiwarhead': { weight: 420, firepower: 180, antiAir: 70, accuracy: 0.93, barrels: 4 },
  'weapon.missile.vls.special': { weight: 520, firepower: 260, accuracy: 0.90, barrels: 2 },
  'weapon.missile.large': { weight: 680, firepower: 300, accuracy: 0.86, barrels: 1 },
  'weapon.missile.rocket.20cm': { weight: 260, firepower: 88, antiAir: 18, accuracy: 0.66, barrels: 12 },
}

const bridgeClasses = { dd: 'destroyer', ca: 'cruiser', bb: 'battleship' } as const
const bridgeNames = { dd: '駆逐', ca: '巡洋', bb: '戦艦' }
const bridgeCountries = { jp: '日', us: '米', uk: '英', de: '独' }

const INSPIRED_BRIDGE_PARTS: HLGPartDefinition[] = bridgeModels.map(model => ({
  partId: model.partId,
  name: bridgeNames[model.hull] + (model.position === 'front' ? '前' : '後') + '艦橋（' + bridgeCountries[model.country] + '）',
  category: 'bridge',
  footprint: bridgeShape(model.partId)!.footprint,
  weight: model.weight,
  cost: model.cost,
  allowedShipClasses: [bridgeClasses[model.hull]],
  allowedZones: model.position === 'rear' ? ['mid', 'aft', 'deck'] : ['mid', 'deck'],
  provides: model.aaControl ? { command: model.command, aaControl: model.aaControl } : { command: model.command },
}))

function auxiliary(key: string, name: string, weight: number, cost: number): HLGPartDefinition {
  return { partId: 'part.aux.' + key, name, weight, cost, category: 'aux', footprint: scaledFootprint(2, 2),
    allowedShipClasses: ['destroyer', 'cruiser', 'battleship'], allowedZones: ['internal'] }
}

const INSPIRED_AUX_PARTS: HLGPartDefinition[] = [
  auxiliary('acoustic', '音波探信儀', 60, 300),
  { partId: 'part.aux.radar', name: '電波探信儀', category: 'aux', footprint: scaledFootprint(2, 2), weight: 80, cost: 350, allowedShipClasses: ['destroyer', 'cruiser', 'battleship'], allowedZones: ['fore', 'mid', 'deck'], provides: { aaControl: 1 } },
  auxiliary('gravity-field', '防御重力場', 380, 1600),
  auxiliary('mystery', '謎の装置', 180, 1400),
  auxiliary('mystery-drive', '謎の推進装置', 220, 1500),
  auxiliary('aegis-basic', 'イージスシステム', 200, 1300),
  auxiliary('charm', 'お守り装置', 80, 900),
  auxiliary('surprise', 'びっくり装置', 100, 1000),
  auxiliary('bargain', 'お得装置', 100, 950),
  auxiliary('fake-results', '戦果捏造装置', 120, 1200),
  auxiliary('drain', '脱力装置', 150, 1300),
  auxiliary('acceleration', '急加減速制御装置', 160, 1200),
  auxiliary('fire-director', '新型火器管制装置', 180, 1500),
  auxiliary('explosive', '新型炸薬', 160, 1100),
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
    ...base, footprint: base.category === 'bridge' ? bridgeShape(id)!.footprint : base.footprint,
    seriesId: base.partId, partId: id, name: base.category === 'bridge' ? name.replace('（', bridgeMark(mark) + '（') : name + bridgeMark(mark),
    // One step saves 2% of the original model's tonnage, rounded to whole tonnes.
    weight: Math.round(base.weight * (1 + (original - index) * .02)),
  }))
}

const engineParts = engineSeries.flatMap(({ key, models }) => models.map((model, index): HLGPartDefinition => {
  const boiler = key === 'boiler'
  // Steam turbine artwork is rotated a quarter turn on installation.
  const turned = key === 'turbine'
  return {
    partId: model.partId, name: model.name, engineType: key, category: boiler ? 'boiler' : 'turbine',
    fixedRotation: turned ? 90 : 0,
    footprint: turned ? { w: model.length, h: model.width } : { w: model.width, h: model.length },
    weight: model.weight, cost: 500 + 400 * index,
    allowedShipClasses: ['destroyer', 'cruiser', 'battleship'], allowedZones: ['mid', 'internal'],
    requires: { power: model.requiredPower, funnelCapacity: model.exhaust }, provides: { power: model.power },
  }
}))

export const HLG_PARTS: HLGPartDefinition[] = [
  ...WEAPON_SHOP.map(toWeaponPart),
  { partId: 'part.bridge.dd', name: '小型艦橋', category: 'bridge', footprint: bridgeShape('part.bridge.dd')!.footprint, weight: 180, cost: 400, allowedShipClasses: ['destroyer', 'cruiser', 'battleship'], allowedZones: ['mid', 'deck'], provides: { command: 1 } },
  { partId: 'part.bridge.ca', name: '大型艦橋', category: 'bridge', footprint: bridgeShape('part.bridge.ca')!.footprint, weight: 520, cost: 900, allowedShipClasses: ['cruiser', 'battleship'], allowedZones: ['mid', 'deck'], provides: { command: 2, aaControl: 1 } },
  { partId: 'part.bridge.bb', name: '戦艦艦橋', category: 'bridge', footprint: bridgeShape('part.bridge.bb')!.footprint, weight: 900, cost: 1400, allowedShipClasses: ['battleship'], allowedZones: ['mid', 'deck'], provides: { command: 3, aaControl: 2 } },
  ...INSPIRED_BRIDGE_PARTS.flatMap(expandSeries),
  ...exhaustParts(),
  ...engineParts,
  { partId: 'part.aux.perfect-aim', name: '必中演算装置', category: 'aux', footprint: scaledFootprint(3, 2), weight: 240, cost: 1800, allowedShipClasses: ['cruiser', 'battleship'], allowedZones: ['fore', 'mid', 'deck'], provides: { command: 1, aaControl: 2, accuracyAssist: 1.0 } },
  { partId: 'part.aux.fantasy-radar', name: '超越照準レーダー', category: 'aux', footprint: scaledFootprint(3, 3), weight: 180, cost: 1200, allowedShipClasses: ['destroyer', 'cruiser', 'battleship'], allowedZones: ['fore', 'mid', 'deck'], provides: { aaControl: 3, accuracyAssist: 0.18 } },
  { partId: 'part.aux.gravity-stabilizer', name: '重力安定装置', category: 'aux', footprint: scaledFootprint(4, 3), weight: 520, cost: 1600, allowedShipClasses: ['cruiser', 'battleship'], allowedZones: ['mid', 'internal'], requires: { power: 40 }, provides: { accuracyAssist: 0.12 } },
  { partId: 'part.aux.auto-loader', name: '無限装填補助機', category: 'aux', footprint: scaledFootprint(3, 3), weight: 420, cost: 1500, allowedShipClasses: ['battleship'], allowedZones: ['mid', 'aft', 'internal'], requires: { power: 35 }, provides: { command: 1 } },
  ...INSPIRED_AUX_PARTS.flatMap(expandSeries),
  { partId: 'part.armor.bulkhead', name: '防御区画', category: 'armor', footprint: scaledFootprint(4, 3), weight: 700, cost: 500, allowedShipClasses: ['cruiser', 'battleship'], allowedZones: ['mid', 'internal'] },
]

export function fitsHullClass(part: HLGPartDefinition, hull: HullCatalogEntry) {
  return part.allowedShipClasses.includes(hull.shipType) &&
    (part.category !== 'funnel' || funnelShape(part.partId)?.size !== 'small' || allowsSmallFunnel(hull)) &&
    (hull.templateId !== LIGHT_CRUISER_ID || !gallerySection(part.partId))
}

// Placement options share their base model's research, dimensions and systems.
export const galleryOptions: HLGPartDefinition[] = HLG_PARTS.flatMap(base => {
  const partId = base.partId + '.aa'
  if (!gallerySection(partId)) return []
  const option = { ...base, partId, name: base.name + '（対空仕様）' }
  // Earlier cruiser designs saved the battleship option under this ID.
  if (partId === 'part.bridge.bb.aa') option.allowedShipClasses = ['cruiser', 'battleship']
  return [option]
})

export const HLG_PART_BY_ID: Record<string, HLGPartDefinition> = Object.fromEntries(
  [...HLG_PARTS, ...galleryOptions].map(part => [part.partId, part]),
)

// VP follows the equipment, independently of the slot or how the weapon is aimed.
function vitalWeapon({ id, type }: (typeof WEAPON_SHOP)[number]): boolean {
  if (type === 'aa') return id.startsWith('weapon.aa.pulse-laser') || id.startsWith('weapon.aa.sam.vls') || id === 'weapon.aa.sam.hybrid'
  if (type === 'torpedo') return id.startsWith('weapon.torpedo.mine.')
  if (type === 'secondary') return id !== 'weapon.secondary.pulse.30mm'
  if (type === 'missile') {
    if (id.startsWith('weapon.missile.asw.')) return id.startsWith('weapon.missile.asw.vls')
    return !/^weapon\.missile\.(ssm|antiship|rocket)\./.test(id) && id !== 'weapon.missile.cruiser.standard'
  }
  return true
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
    vital: vitalWeapon(weapon),
    deckSupport: weapon.family === '機銃' ? 'pivot' : 'base',
    footprint: weapon.family === '機銃' ? { w: 1, h: 1 } : weaponFootprintFor(weapon.id, weapon.type, meta.firepower ?? meta.antiAir ?? 0),
    weight: meta.weight,
    cost: weapon.cost,
    allowedShipClasses: shipClassesForWeapon(weapon.id),
    allowedZones: ['fore', 'mid', 'aft', 'side', 'deck'],
    barrels: meta.barrels,
    ammo: weapon.ammo * PLAYER_AMMO_MULTIPLIER,
    firepower: meta.firepower ? meta.firepower * meta.barrels : undefined,
    antiAir: meta.antiAir ? meta.antiAir * meta.barrels : undefined,
    reload: meta.reload ?? getWeaponConfig(weapon.id, weapon.type).cooldown / TICKS_PER_SECOND,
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

function shipClassesForWeapon(id: string): PlayerShipType[] {
  const spec = specifications.get(id)
  if (isDebugBattery(id) || (spec && spec.weight >= 1000)) return ['battleship']
  if (spec && spec.weight >= 370) return ['cruiser', 'battleship']
  if (id.includes('.bb') || id.includes('406mm') || id.includes('460mm') || id.includes('508mm') || id.includes('610mm.long') || id.includes('800mm') || id.includes('1000mm') || id.includes('wave') || id.includes('particle') || id.includes('rail') || id.includes('dimension') || id.includes('battleship')) return ['battleship']
  if (id.includes('.cl') || id.includes('cruiser') || id.includes('203mm') || id.includes('155mm') || id.includes('large') || id.includes('multiwarhead') || id.includes('special') || id.includes('neutrino')) return ['cruiser', 'battleship']
  return ['destroyer', 'cruiser', 'battleship']
}

function scaledFootprint(w: number, h: number): HLGFootprint {
  return { w: w * FOOTPRINT_SCALE - 1, h: h * FOOTPRINT_SCALE - 1 }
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
