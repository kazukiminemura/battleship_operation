import { Box3 } from 'three'
import { expect, it } from 'vitest'
import { GUN_MOUNT_HEIGHTS } from '../../src/game/data/gun-mount-geometry'
import { MODEL_UNITS_PER_METRE as metre } from '../../src/game/data/ship-dimensions'
import { gunPedestal } from '../../src/game/rendering/barbette'

it.each([.42, .8, 1.6, 3.3, 7])('keeps the fixed gun support inside its %sm radius at every deck height', radiusM => {
  const radius = radiusM * metre
  for (const heightM of GUN_MOUNT_HEIGHTS.slice(1)) {
    const height = heightM * metre
    const mesh = gunPedestal(radius, height)
    const { min, max } = new Box3().setFromObject(mesh, true)
    expect(min.toArray()).toEqual([-radius, -height / 2, -radius].map(x => Math.fround(x)))
    expect(max.toArray()).toEqual([radius, height / 2, radius].map(x => Math.fround(x)))
    const pos = mesh.geometry.getAttribute('position')
    const radial = Array.from({ length: pos.count }, (_, i) => Math.hypot(pos.getX(i), pos.getZ(i)))
    expect(Math.max(...radial)).toBeCloseTo(radius, 6)
  }
})

it('shares a single tinted mesh per size without sharing the mount position', () => {
  const a = gunPedestal(7 * metre, 8 * metre), b = gunPedestal(7 * metre, 8 * metre)
  a.position.x = 3
  expect(b.position.x).toBe(0)
  expect(a.geometry).toBe(b.geometry)
  expect(a.material).toBe(b.material)
  expect(a.material.vertexColors).toBe(true)
  expect(a.geometry.getAttribute('color').count).toBe(a.geometry.getAttribute('position').count)
  expect(a.geometry.index!.count / 3).toBeLessThan(1200)
})
