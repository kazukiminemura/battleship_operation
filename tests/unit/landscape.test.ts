import * as THREE from 'three'
import { expect, it } from 'vitest'
import { groundMaterial, headland, shoreline } from '../../src/game/rendering/landscape'

const coast = [[0, 0], [5400, 0], [5400, 5400], [0, 5400]].map(([x, y]) => new THREE.Vector2(x, y))

it('keeps the entire coast at sea level and creates inland ridges with a shared mineral relief', () => {
  const hill = headland(coast)
  const pos = hill.getAttribute('position')
  const normal = hill.getAttribute('normal')
  let peak = 0
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i)
    if (!x || !y || x === 5400 || y === 5400) expect(pos.getZ(i)).toBe(0)
    peak = Math.max(peak, pos.getZ(i))
    expect(normal.getZ(i)).toBeGreaterThan(0)
  }
  expect(peak).toBeGreaterThan(450)
  const ground = groundMaterial()
  const color = ground.map as THREE.DataTexture
  const relief = ground.normalMap as THREE.DataTexture
  expect(color.image.width).toBe(relief.image.width)
  expect(relief.image.data).not.toEqual(color.image.data)
  ground.map!.dispose()
  ground.normalMap!.dispose()
  ground.dispose()
  hill.dispose()
})

it('keeps the shoreline visible farther than its trees and clears graded pads without moving other trees', () => {
  const hill = headland(coast)
  const shore = shoreline(coast, hill)
  const eye = new THREE.Vector3(2700, -600, 170)
  shore.update(eye, 1)
  const trees = shore.getObjectByName('pine-groves') as THREE.InstancedMesh
  const rocks = shore.getObjectByName('reef-stone') as THREE.InstancedMesh
  expect(trees.count).toBeGreaterThan(10)
  expect(rocks.count).toBeGreaterThan(0)
  const first = new THREE.Matrix4()
  trees.getMatrixAt(0, first)
  shore.setPads([new THREE.Box3().setFromBufferAttribute(hill.getAttribute('position') as THREE.BufferAttribute)])
  shore.update(eye, 2)
  expect(trees.count).toBe(0)
  expect(rocks.count).toBe(0)
  shore.setPads([])
  shore.update(eye, 3)
  const restored = new THREE.Matrix4()
  trees.getMatrixAt(0, restored)
  expect(restored).toEqual(first)
  shore.update(new THREE.Vector3(2700, -7600, 170), 4)
  expect(trees.visible).toBe(false)
  expect(shore.visible).toBe(true)
  shore.update(new THREE.Vector3(2700, -10500, 170), 5)
  expect(shore.visible).toBe(false)
  shore.dispose()
  hill.dispose()
})
