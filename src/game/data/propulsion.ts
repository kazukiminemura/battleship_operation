import { modelNumerals } from './equipment-series'

export type EngineType = 'boiler' | 'turbine' | 'gas' | 'nuclear'

interface EngineModel {
  partId: string
  name: string
  weight: number
  power: number
  requiredPower: number
  exhaust: number
  width: number
  length: number
}

function series(key: EngineType, name: string, specs: [weight: number, power: number, requiredPower: number, exhaust: number, width: number, length: number][]) {
  const legacy = key === 'boiler' || key === 'turbine'
  const models: EngineModel[] = specs.map(([weight, power, requiredPower, exhaust, width, length], index) => {
    const suffix = legacy && index < 2 ? ['light', 'heavy'][index] : index + 1
    const label = name + modelNumerals[index]
    return { partId: `part.${key}.${suffix}`, name: label, weight, power, requiredPower, exhaust, width, length }
  })
  return { key, name, models }
}

// Installed width and length in grid cells. Odd spans center each machine on its pivot.
// Boilers provide steam, turbines convert it into drive power. Gas and nuclear
// engines also support direct drive without an external boiler.
export const engineSeries = [
  series('boiler', 'ボイラー', [
    [420, 55, 0, 25, 5, 5], [900, 110, 0, 45, 7, 7], [860, 130, 0, 50, 5, 7], [820, 150, 0, 55, 5, 7],
    [780, 170, 0, 60, 5, 7], [740, 190, 0, 65, 5, 5], [700, 210, 0, 70, 5, 5],
  ]),
  series('turbine', 'タービン', [
    [360, 20, 30, 0, 3, 5], [780, 45, 50, 0, 5, 7], [740, 60, 60, 0, 5, 7], [700, 75, 70, 0, 5, 7],
    [660, 90, 80, 0, 3, 7], [620, 105, 90, 0, 3, 7], [580, 120, 100, 0, 3, 7],
  ]),
  series('gas', 'ガスタービン', [
    [740, 70, 0, 20, 7, 5], [700, 90, 0, 25, 5, 5], [660, 110, 0, 30, 5, 5], [620, 130, 0, 30, 5, 5], [580, 150, 0, 35, 5, 5],
  ]),
  series('nuclear', '原子力', [
    [1450, 135, 0, 0, 7, 5], [1350, 160, 0, 0, 7, 5], [1250, 185, 0, 0, 7, 5], [1150, 210, 0, 0, 7, 5], [1050, 235, 0, 0, 7, 5],
  ]),
]
