import { expect, it } from 'vitest'
import { naturalCoastline, pointInCoast } from '../../src/game/data/coastlines'

it('matches uncached polygon contact at coast vertices, bays and bounds', () => {
  const island = { id: 'reef', x: 8500, y: 7850, rx: 660, ry: 1160 }
  for (const variant of [0, 1, 2]) {
    const coast = naturalCoastline(island, variant)
    const uncached = coast.slice()
    const samples = [...coast, island]
    for (let x = 7700; x <= 9300; x += 80) {
      for (let y = 6400; y <= 9300; y += 100) samples.push({ x, y })
    }
    const classify = (points: typeof coast) => samples.map(({ x, y }) => pointInCoast(x, y, points))
    expect(classify(coast)).toEqual(classify(uncached))
  }
})
