import { expect, it } from 'vitest'
import { campaignStages } from '../../src/game/data/campaign-stages'
import { CHART_SCALE } from '../../src/game/data/sea-scale'
import { COAST_SPAN, campaignCoast, naturalCoastline, pointInCoast } from '../../src/game/data/coastlines'
import { createInitialState } from '../../src/game/data/masterdata'
import { courseBlocked, firstShoreImpact } from '../../src/game/simulation/shore-contact'

it('preserves hull and projectile contacts at coast section boundaries', () => {
  const state = createInitialState('battleship', 60)
  const ship = state.entities.get('ship.player')!
  if (ship.kind !== 'ship') throw new Error('Missing battleship')
  for (const island of state.mapObstacles) {
    const points = island.points
    if (!points || points.length < 16) continue
    const plain = [{ ...island, points: points.slice() }]
    for (let i = 0; i < points.length; i += 16) {
      const a = points.at(i - 1)!, b = points[i]!
      const angle = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2
      const offset = (d: number) => ({
        x: (a.x + b.x) / 2 + d * Math.cos(angle),
        y: (a.y + b.y) / 2 + d * Math.sin(angle), z: 0,
      })
      const from = offset(-700), to = offset(700)
      const hull = { ...ship, pos: from }
      expect(firstShoreImpact(from, to, [island])).toEqual(firstShoreImpact(from, to, plain))
      expect(courseBlocked(hull, angle, 1400, [island])).toBe(courseBlocked(hull, angle, 1400, plain))
      expect(courseBlocked(hull, angle, 100, [island])).toBe(courseBlocked(hull, angle, 100, plain))
    }
  }
})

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

it('does not leave kilometre-long crop edges inside the expanded charts', () => {
  for (const stage of campaignStages) {
    for (const { points, port } of stage.mapObstacles) {
      if (port || !points) continue
      for (const axis of ['x', 'y'] as const) {
        for (const edge of [stage.origin[axis], stage.origin[axis] + COAST_SPAN * CHART_SCALE]) {
          const cut = points.some((a, i) => {
            const b = points[(i + 1) % points.length]!
            return Math.abs(a[axis] - edge) <= 32 * CHART_SCALE && Math.abs(b[axis] - edge) <= 32 * CHART_SCALE
              && Math.hypot(a.x - b.x, a.y - b.y) >= 1000
          })
          expect(cut, stage.name).toBe(false)
        }
      }
    }
  }
})

it('extends a cut across the closing edge but leaves inland polygons untouched', () => {
  const origin = { x: 12000, y: 12000 }
  const strip = [[0, 1000], [3000, 1000], [3000, 5000], [0, 5000]]
  const coast = campaignCoast(strip, origin)
  expect(pointInCoast(11900, 24000, coast)).toBe(true)
  expect(pointInCoast(11900, 15000, coast)).toBe(false)
  expect(campaignCoast(strip.slice(1, 3).concat([[1000, 3000]]), origin)).toEqual([
    { x: 24000, y: 16000 }, { x: 24000, y: 32000 }, { x: 16000, y: 24000 },
  ])
})
