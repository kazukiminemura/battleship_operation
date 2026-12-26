import { expect, it } from 'vitest'
import { equipmentSeries } from '../../src/game/data/equipment-series'
import { partRatings, systemRatings } from '../../src/game/data/system-ratings'

it('maps every fire-delay mark to an area reduction without adding concentration', () => {
  const models = equipmentSeries('part.aux.fire-delay')
  expect(models.map(model => partRatings(model.id))).toEqual(
    [10, 20, 27, 35, 42, 48, 54, 60, 66].map(dispersionArea => ({ dispersionArea })),
  )
})

it('uses only the strongest fitted delay while preserving convergence bonuses', () => {
  const first = { partId: 'part.aux.fire-delay.mk1' }
  const second = { partId: 'part.aux.fire-delay.mk2' }
  const convergence = { partId: 'part.aux.convergence.mk1' }
  expect(systemRatings([convergence]).dispersionArea).toBe(0)
  for (const parts of [[first, second, second], [second, first]]) {
    expect(systemRatings([...parts, convergence])).toMatchObject({
      dispersionArea: 20, concentration: 30, accuracy: 10,
    })
  }
})
