import { modelNumerals } from './equipment-series'
import type { HLGPartDefinition } from '../../designer/hlg-system'
import type { HullCatalogEntry } from './hull-catalog'
import { LIGHT_CRUISER_ID } from './default-armament'
import { funnelCountries, funnelPartId, funnelShape } from './funnel-shape'

function series(country: keyof typeof funnelCountries, key: 'small' | 'large', name: string, weight: number, exhaust: number, step: number) {
  const models = modelNumerals.map((mark, index) => ({
    partId: funnelPartId(country, key, index + 1),
    name: name + mark + ({ jp: '', us: '（米）', uk: '（英）', de: '（独）' } as const)[country],
    weight: weight + index * step,
    exhaust: exhaust + index * step,
  }))
  return { key, country, name: name + '（' + funnelCountries[country] + '）', models }
}

export const exhaustSeries = (Object.keys(funnelCountries) as (keyof typeof funnelCountries)[]).flatMap(country => [
  series(country, 'small', '小型煙突', 90, 35, 5),
  series(country, 'large', '大型煙突', 220, 75, 10),
])

export const starterFunnels: readonly string[] = ['part.funnel.small', 'part.funnel.large']

export function allowsSmallFunnel(hull: HullCatalogEntry) {
  return hull.shipType === 'destroyer' || hull.templateId === LIGHT_CRUISER_ID || hull.national?.family === '軽巡洋艦'
}

export function exhaustParts(): HLGPartDefinition[] {
  return exhaustSeries.flatMap(({ key, models }) => {
    const small = key === 'small'
    return models.map(({ partId, name, weight, exhaust }, index): HLGPartDefinition => ({
      partId, name, weight, category: 'funnel', fixedRotation: 0,
      footprint: funnelShape(partId)!.footprint,
      cost: (small ? 180 : 360) + index * (small ? 10 : 20),
      allowedShipClasses: small ? ['destroyer', 'cruiser'] : ['cruiser', 'battleship'],
      allowedZones: ['mid', 'deck'],
      provides: { smokeExhaust: exhaust },
    }))
  })
}
