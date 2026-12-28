import { expect, it } from 'vitest'
import { shellFrame } from '../../src/game/rendering/chase-shell'

it('selects the Blender base, broadside and nose from the flight direction relative to the eye', () => {
  const rear = shellFrame(1, 1, 'AP')
  expect(rear).toMatchObject({ column: 0, row: 0 })
  expect(rear.base).toBeCloseTo(0)
  const side = shellFrame(1, 0, 'HE')
  expect(side).toMatchObject({ column: 6, row: 1 })
  expect(side.base).toBeCloseTo(-1.74 * side.width)
  const nose = shellFrame(1, -1, 'SAP')
  expect(nose).toMatchObject({ column: 12, row: 2 })
  expect(nose.base).toBeCloseTo(0)
})

it('shrinks receding shells without losing distant tracers or selecting a non-existent view', () => {
  const near = shellFrame(1, 1 + Number.EPSILON, 'AP')
  const far = shellFrame(.01, 1, 'AP')
  expect(near.column).toBe(0)
  expect(near.width).toBeGreaterThan(far.width)
  expect(far.width).toBeGreaterThan(1)
})
