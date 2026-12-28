import { BufferGeometry, Mesh, Triangle, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { deckWaterway } from '../../src/game/rendering/naval-geometry'
import { wartimeHousing } from '../../src/game/rendering/wartime-housing'

it.each([
  [127, 4.9, 2.55, 4.8, [-.75, .75], 'destroyer-shield'],
  [203, 7.1, 3.45, 7.6, [-.95, .95], 'cruiser-armor'],
  [460, 15, 5.85, 15.1, [-3.5, 0, 3.5], 'superheavy-armor'],
] as const)('closes the %s mm armour chamfers within the original traverse envelope', (mm, w, h, d, axes, name) => {
  const group = wartimeHousing(mm, w, h, d, [...axes])
  const shell = group.getObjectByName(name) as Mesh
  const geometry = shell.geometry
  const p = geometry.getAttribute('position'), index = geometry.index!
  const tri = new Triangle(), normal = new Vector3()
  const edges = new Map<string, number>()
  let bevels = 0
  for (let i = 0; i < index.count; i += 3) {
    tri.setFromAttributeAndIndices(p, index.getX(i), index.getX(i + 1), index.getX(i + 2))
    expect(tri.getArea()).toBeGreaterThan(0)
    const points = [tri.a, tri.b, tri.c]
    const up = tri.getNormal(normal).y
    if (up > .1 && up < .999 && points.every(v => v.y > .94 * h)) bevels++
    // Plate boundaries have separate normals but each geometric edge must
    // meet exactly one neighbour, including the transition at the foot.
    const vertices = points.map(v => v.toArray().join(','))
    vertices.forEach((a, j) => {
      const key = [a, vertices[(j + 1) % 3]!].sort().join('/')
      edges.set(key, (edges.get(key) ?? 0) + 1)
    })
  }
  expect(new Set(edges.values())).toEqual(new Set([2]))
  expect(bevels).toBeGreaterThanOrEqual(8)
  expect(index.count / 3).toBeLessThan(200)
  geometry.computeBoundingBox()
  const box = geometry.boundingBox!
  expect(box.min.toArray()).toEqual([-w / 2, h * .21, -d / 2].map(Math.fround))
  expect(box.max.toArray()).toEqual([w / 2, h, d / 2].map(Math.fround))
})

it('splits the sloped waterway highlight from the vertical return on both sides', () => {
  const deck = new BufferGeometry().setFromPoints([new Vector3(-1, 1, 1), new Vector3(1, 1, 1)])
  const { geometry } = deckWaterway(deck, 1)
  const p = geometry.getAttribute('position'), n = geometry.getAttribute('normal')
  for (const side of [-1, 1]) {
    const join = Array.from({ length: p.count }, (_, i) => i)
      .filter(i => p.getX(i) > 0 && p.getZ(i) * side > 1 && p.getY(i) > 1)
    expect(join).toHaveLength(2)
    expect(join.some(i => n.getY(i) > .5 && n.getZ(i) * side > .5)).toBe(true)
    expect(join.some(i => Math.abs(n.getY(i)) < .001 && n.getZ(i) * side > .99)).toBe(true)
  }
})
