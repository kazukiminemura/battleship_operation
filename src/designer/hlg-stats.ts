import { designHullSize } from '../game/data/hull-size'
import { systemRatings } from '../game/data/system-ratings'
import { gallerySection, galleryRating } from '../game/data/yamato-aa'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import type { PlayerShipType } from '../game/data/masterdata'
import type { HLGDesign, HLGStats } from './hlg-types'
import { HLG_PART_BY_ID } from './hlg-parts'
import { calculateArmorStats } from './hlg-armor'
import { mountedWeight, isTorpedoRack, mountCount } from './hlg-slots'
import { validateHLGDesign, equipmentCategory } from './hlg-placement'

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
  let hasBoiler = false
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
    const section = gallerySection(part.partId, component.factoryGallery)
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
      if (equipmentCategory(part) === 'boiler') hasBoiler = true
      if (part.engineType) boilerPowerProvided += part.provides?.power ?? 0
      auxPowerRequired += part.requires?.power ?? 0
    }
  }

  const maxWeight = designHullSize(hull.templateId).maxWeight
  const weightRatio = Math.min(1.5, totalWeight / maxWeight)
  const needsSteam = turbinePowerRequired > 0
  const hasPowerSource = hasBoiler || (!needsSteam && boilerPowerProvided > 0)
  const hasTurbine = design.components.some(c => c.category === 'turbine')
  const speed = hasPowerSource && hasTurbine
    ? propulsionSpeed(hull, powerProvided - powerRequired, weightRatio)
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

export function propulsionSpeed(hull: HullCatalogEntry, netPower: number, weightRatio: number) {
  const propulsionRatio = Math.min(maxPropulsionRatio, Math.max(0, netPower) / propulsionTarget(hull.shipType))
  return Math.max(4, hull.maxSpeed * 10 * (0.42 + propulsionRatio * 0.72) * (1 - Math.min(0.45, weightRatio * 0.28)))
}

const maxPropulsionRatio = 1.25
export function propulsionCap(shipClass: PlayerShipType) {
  return maxPropulsionRatio * propulsionTarget(shipClass)
}

function propulsionTarget(shipClass: PlayerShipType): number {
  return shipClass === 'destroyer' ? 70 : shipClass === 'cruiser' ? 130 : 190
}
