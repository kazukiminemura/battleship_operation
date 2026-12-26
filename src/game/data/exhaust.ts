import { modelNumerals } from './equipment-series'
import type { HLGFootprint, HLGPartDefinition } from '../../designer/hlg-system'

function series(key: 'small' | 'large', name: string, weight: number, exhaust: number, step: number) {
  const models = modelNumerals.map((mark, index) => ({
    partId: 'part.funnel.' + key + (index ? '.' + (index + 1) : ''),
    name: name + mark,
    weight: weight + index * step,
    exhaust: exhaust + index * step,
  }))
  return { key, name, models }
}

// Keep the original IDs and ratings for saved ships. Higher marks use the same deck space.
export const exhaustSeries = [
  series('small', '小型煙突', 90, 35, 5),
  series('large', '大型煙突', 220, 75, 10),
]

export function exhaustParts(scale: (w: number, h: number) => HLGFootprint): HLGPartDefinition[] {
  return exhaustSeries.flatMap(({ key, models }) => {
    const small = key === 'small'
    return models.map(({ partId, name, weight, exhaust }, index): HLGPartDefinition => ({
      partId, name, weight, category: 'funnel', fixedRotation: 0,
      footprint: small ? scale(2, 2) : scale(3, 3),
      cost: (small ? 180 : 360) + index * (small ? 10 : 20),
      allowedShipClasses: small ? ['destroyer', 'cruiser', 'battleship'] : ['cruiser', 'battleship'],
      allowedZones: ['mid', 'deck'],
      provides: { smokeExhaust: exhaust },
    }))
  })
}
