import { designHullSize } from '../game/data/hull-size'
import { systemRatings } from '../game/data/system-ratings'
import { gallerySection, galleryRating } from '../game/data/yamato-aa'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { LIGHT_CRUISER_ID } from '../game/data/default-armament'
import type { HLGDesign, HLGPartDefinition, HLGStats } from './hlg-types'
import { HLG_PART_BY_ID } from './hlg-parts'
import { calculateArmorStats } from './hlg-armor'
import { mountedWeight, isTorpedoRack, mountCount } from './hlg-slots'
import { validateHLGDesign } from './hlg-placement'
import { machineryRoom } from './hlg-grid'

export function calculateHLGStats(hull: HullCatalogEntry, design: HLGDesign): HLGStats {
  const warnings = validateHLGDesign(hull, design)
  const armor = calculateArmorStats(hull, design)
  let totalWeight = armor.weight
  let galleryPower = 0
  let totalFirepower = 0
  let totalAntiAir = 0
  let accuracySum = 0
  let weaponCount = 0
  const plant = propulsionPlant([])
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
    addPower(plant, part)
    smokeProvided += part.provides?.smokeExhaust ?? 0
    smokeRequired += part.requires?.funnelCapacity ?? 0
  }

  const maxWeight = designHullSize(hull.templateId).maxWeight
  const weightRatio = Math.min(1.5, totalWeight / maxWeight)
  const { steamSupply, nuclearOutput, gasOutput, turbineDemand: turbinePowerRequired,
    turbineOutput: turbinePowerProvided, auxPowerRequired } = plant
  const boilerPowerProvided = steamSupply + nuclearOutput + gasOutput
  const needsSteam = turbinePowerRequired > 0
  const { hasPowerSource, hasTurbine, shaftPower, speed } = propulsion(hull, plant, weightRatio)
  const turnRate = Math.max(0.4, hull.turnRate * 1000 * (1 - Math.min(0.55, weightRatio * 0.34)))
  const systemWarnings = [
    systems.command <= 0 ? '艦橋がありません' : null,
    smokeProvided < smokeRequired ? '排煙能力が不足しています' : null,
    !hasPowerSource ? (needsSteam ? '蒸気タービンにはボイラーか原子炉が必要です' : '主缶がありません') : null,
    !hasTurbine ? (nuclearOutput ? '原子炉には蒸気タービンが必要です' : '主機がありません') : null,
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
    powerRequired: turbinePowerRequired + auxPowerRequired,
    powerProvided: boilerPowerProvided,
    steamSupply, nuclearOutput, gasOutput, shaftPower,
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

const emptyPlant = { steamSupply: 0, turbineDemand: 0, turbineOutput: 0, nuclearOutput: 0, gasOutput: 0, auxPowerRequired: 0 }
type Plant = typeof emptyPlant

export function propulsionPlant(parts: Iterable<HLGPartDefinition>, base = emptyPlant) {
  const plant = { ...base }
  for (const part of parts) addPower(plant, part)
  return plant
}

function addPower(plant: Plant, part: HLGPartDefinition) {
  const output = part.provides?.power ?? 0
  switch (part.engineType) {
    case 'boiler': plant.steamSupply += output; break
    case 'nuclear': plant.nuclearOutput += output; break
    case 'gas': plant.gasOutput += output; break
    case 'turbine':
      plant.turbineDemand += part.requires?.power ?? 0
      plant.turbineOutput += output
      return
  }
  plant.auxPowerRequired += part.requires?.power ?? 0
}

// Calibrate a starter turbine (20) to the original starter pair's 45 power.
const starterShaftPower = 45
const steamDriveScale = starterShaftPower / 20

function propulsion(hull: HullCatalogEntry, plant: Plant, weightRatio: number) {
  const { steamSupply, turbineDemand, turbineOutput, gasOutput, nuclearOutput, auxPowerRequired } = plant
  const steamOutput = steamSupply + nuclearOutput
  const hasPowerSource = steamOutput > 0 || (!turbineDemand && gasOutput > 0)
  const hasTurbine = turbineOutput > 0 || (!nuclearOutput && gasOutput > 0)
  if (!hasPowerSource || !hasTurbine) return { hasPowerSource, hasTurbine, shaftPower: 0, speed: 0 }
  // Reactors and boilers supply steam only. Only gas turbines drive the shaft directly.
  const steam = Math.max(0, steamOutput - auxPowerRequired)
  const direct = Math.max(0, gasOutput - Math.max(0, auxPowerRequired - steamOutput))
  const utilization = turbineDemand ? Math.min(1, steam / turbineDemand) : 0
  const shaftPower = direct + steamDriveScale * turbineOutput * utilization
  return { hasPowerSource, hasTurbine, shaftPower, speed: speedForPower(hull, shaftPower, weightRatio) }
}

export function propulsionSpeed(hull: HullCatalogEntry, plant: Plant, weightRatio: number) {
  return propulsion(hull, plant, weightRatio).speed
}

// Reference knots before applying the load penalty.
function referenceSpeed(hull: HullCatalogEntry) {
  const family = hull.national?.family
  if (hull.shipType === 'destroyer') return 122
  if (hull.shipType === 'battleship') return 80
  if (family === '空母') return 92
  if (family === '潜水艦') return 86
  if (family === '潜水空母') return 82
  if (hull.templateId === LIGHT_CRUISER_ID || family === '軽巡洋艦') return 97
  return 86
}

function referencePower(hull: HullCatalogEntry) {
  const { maxWeight } = designHullSize(hull.templateId)
  // Reserve space in the weight budget for the prototype batteries before
  // sizing the plant. A turbine VII and its share of a reactor V use ~36 cells.
  const reserve = hull.shipType === 'destroyer' ? 0 : 4000
  const byWeight = (maxWeight - reserve) / (hull.shipType === 'destroyer' ? 1700 : 1500)
  const byArea = machineryRoom(hull).length * .6 / 36
  return 270 * Math.max(2, Math.floor(Math.min(byWeight, byArea)))
}

function speedForPower(hull: HullCatalogEntry, power: number, weightRatio: number) {
  const target = hull.shipType === 'destroyer' ? 70 : hull.shipType === 'cruiser' ? 130 : 190
  const starter = starterShaftPower / target
  const weightFactor = 1 - Math.min(0.45, weightRatio * 0.28)
  if (power > starterShaftPower) {
    const initial = hull.maxSpeed * 10 * (0.42 + starter * 0.72)
    const ratio = (power - starterShaftPower) / (referencePower(hull) - starterShaftPower)
    // Above design power the remaining gain is small enough for extra mass to matter.
    const gain = ratio <= 1 ? ratio ** .85 : 1 + .08 * (1 - 1 / ratio)
    return (initial + (referenceSpeed(hull) - initial) * gain) * weightFactor
  }
  const drive = starter * Math.log1p(power / target) / Math.log1p(starter)
  return hull.maxSpeed * 10 * (0.42 + drive * 0.72) * weightFactor
}
