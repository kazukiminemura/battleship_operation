import { NATIONAL_HULLS } from '../game/data/hull-catalog'
import { designHullSize } from '../game/data/hull-size'

type Hull = typeof NATIONAL_HULLS[number]
export const countries = ['日本型', '米国型', '英国型', 'ドイツ型']
const comparisonKey = (hull: Hull) => hull.templateId.split('.').slice(3).join('.')

// Align by model, including gaps such as the British-only destroyer VII.
// Numbered hulls precede variants, which retain their catalog order.
export function comparisonRows(hulls: Hull[], order: string) {
  const groups = new Map<string, Map<string, Hull>>()
  for (const hull of hulls) {
    const key = comparisonKey(hull)
    if (!groups.has(key)) groups.set(key, new Map())
    groups.get(key)!.set(hull.national.country, hull)
  }
  const rows = [...groups].map(([key, byCountry]) => {
    const models = [...byCountry.values()]
    const hp = Math.max(...models.map(h => h.hp))
    const speed = Math.max(...models.map(h => h.maxSpeed))
    const weight = Math.max(...models.map(h => designHullSize(h.templateId).maxWeight))
    const price = Math.min(...models.map(h => h.national.cost))
    const rank = Number(key.split('.')[1]) || Number.MAX_SAFE_INTEGER
    const score = order === 'price' ? price : order === 'hp' ? -hp : order === 'speed' ? -speed : -weight
    return { key, byCountry, models, rank, score, family: models[0]!.national.family }
  })
  const families = [...new Set(rows.map(r => r.family))]
  return rows.sort((a, b) => order ? a.score - b.score :
    families.indexOf(a.family) - families.indexOf(b.family) || a.rank - b.rank)
}
