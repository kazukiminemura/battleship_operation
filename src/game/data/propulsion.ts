import { modelNumerals } from './equipment-series'

export type EngineType = 'boiler' | 'turbine' | 'gas' | 'nuclear'

interface EngineModel {
  partId: string
  name: string
  weight: number
  power: number
  requiredPower: number
  exhaust: number
}

function series(key: EngineType, name: string, specs: [weight: number, power: number, requiredPower: number, exhaust: number][]) {
  const legacy = key === 'boiler' || key === 'turbine'
  const models: EngineModel[] = specs.map(([weight, power, requiredPower, exhaust], index) => {
    const suffix = legacy && index < 2 ? ['light', 'heavy'][index] : index + 1
    const label = name + modelNumerals[index]
    return { partId: `part.${key}.${suffix}`, name: label, weight, power, requiredPower, exhaust }
  })
  return { key, name, models }
}

// The initial pair yields 45 net power. Later models trade weight and exhaust
// for power, then shed weight as smaller hulls reach their propulsion cap.
export const engineSeries = [
  series('boiler', 'ボイラー', [
    [420, 55, 0, 25], [900, 110, 0, 45], [860, 130, 0, 50], [820, 150, 0, 55],
    [780, 170, 0, 60], [740, 190, 0, 65], [700, 210, 0, 70],
  ]),
  series('turbine', 'タービン', [
    [360, 20, 30, 0], [780, 45, 50, 0], [740, 60, 60, 0], [700, 75, 70, 0],
    [660, 90, 80, 0], [620, 105, 90, 0], [580, 120, 100, 0],
  ]),
  series('gas', 'ガスタービン', [
    [740, 70, 0, 20], [700, 90, 0, 25], [660, 110, 0, 30], [620, 130, 0, 30], [580, 150, 0, 35],
  ]),
  series('nuclear', '原子力', [
    [1450, 135, 0, 0], [1350, 160, 0, 0], [1250, 185, 0, 0], [1150, 210, 0, 0], [1050, 235, 0, 0],
  ]),
]
