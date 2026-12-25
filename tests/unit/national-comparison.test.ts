import { expect, it } from 'vitest'
import { comparisonRows, countries } from '../../src/designer/national-comparison'
import { NATIONAL_HULLS } from '../../src/game/data/hull-catalog'

it('aligns every national model without filling gaps with the next hull', () => {
  const rows = comparisonRows(NATIONAL_HULLS, '')
  const models = rows.flatMap(row => countries.flatMap(country => row.byCountry.get(country) ?? []))
  expect(models).toHaveLength(NATIONAL_HULLS.length)
  expect(new Set(models)).toEqual(new Set(NATIONAL_HULLS))
  const destroyers = rows.filter(row => row.family === '駆逐艦')
  expect(destroyers[6]!.key).toBe('dd.7')
  expect([...destroyers[6]!.byCountry.keys()]).toEqual(['英国型'])
  expect(destroyers[7]!.key).toBe('dd.light')
  expect(destroyers[7]!.byCountry.size).toBe(4)
})

it.each(['price', 'hp', 'speed', 'weight'])('sorts whole comparison rows by %s', order => {
  const rows = comparisonRows(NATIONAL_HULLS, order)
  for (const [i, row] of rows.entries()) {
    if (i) expect(row.score).toBeGreaterThanOrEqual(rows[i - 1]!.score)
    for (const [country, model] of row.byCountry) {
      expect(model.national.country).toBe(country)
      expect(model.templateId.endsWith('.' + row.key)).toBe(true)
    }
  }
})
