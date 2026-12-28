import * as THREE from 'three'
import { expect, it, vi } from 'vitest'
import { distanceToCoast, inlandLimit } from '../../src/game/rendering/coastal-relief'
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

it('keeps narrow inlets and both winding orders in the shoreline distance bands', () => {
  const points = [[0, 0], [16000, 0], [16000, 16000], [1900, 16000], [1900, 600],
    [1200, 600], [1200, 16000], [0, 16000]].map(([x, y]) => new THREE.Vector2(x, y))
  for (const coast of [points, points.slice().reverse()]) {
    const distance = distanceToCoast(coast)
    expect(distance(600, 14200)).toBe(600)
    expect(distance(2120, 1350)).toBe(220)
    expect(distance(1550, 510)).toBe(90)
    expect(distance(1090, 14200)).toBe(110)
    expect(distance(9000, 8000)).toBe(inlandLimit)
  }
})

it('skips distant and aft forests, then reuses instance data as the ship advances', () => {
  const hill = headland(coast)
  const shore = shoreline(coast, hill)
  const camera = new THREE.PerspectiveCamera(48, 1.8)
  camera.up.set(0, 0, 1)
  camera.position.set(2700, -9900, 145)
  shore.update(camera.position, 0, camera)
  expect(shore.getObjectByName('pine-groves')).toBeUndefined()
  camera.position.y = -975
  camera.lookAt(2700, -4000, 0)
  shore.update(camera.position, 1, camera)
  expect(shore.getObjectByName('pine-groves')).toBeUndefined()
  camera.lookAt(2700, 1700, 0)
  shore.update(camera.position, 2, camera)
  const trees = shore.getObjectByName('pine-groves') as THREE.InstancedMesh
  expect(trees.count).toBeGreaterThan(100)
  expect(trees.count).toBeLessThanOrEqual(trees.instanceMatrix.count)
  const version = trees.instanceMatrix.version
  const first = new THREE.Matrix4()
  trees.getMatrixAt(0, first)
  camera.position.y += 80
  shore.update(camera.position, 3, camera)
  expect(trees.instanceMatrix.version).toBe(version)
  camera.position.y = -10500
  shore.update(camera.position, 4, camera)
  camera.position.y = -975
  shore.update(camera.position, 5, camera)
  expect(trees.instanceMatrix.version).toBeGreaterThan(version)
  const restored = new THREE.Matrix4()
  trees.getMatrixAt(0, restored)
  expect(restored).toEqual(first)
  shore.dispose()
  hill.dispose()
})

it('shares the tree atlas and its depth cutout until the final island releases them', () => {
  const hill = headland(coast)
  const left = shoreline(coast, hill), right = shoreline(coast, hill)
  for (const bank of [left, right]) bank.update(new THREE.Vector3(0, -450, 45), 0)
  const a = left.getObjectByName('pine-groves') as THREE.InstancedMesh
  const b = right.getObjectByName('pine-groves') as THREE.InstancedMesh
  const atlas = (a.material as THREE.MeshLambertMaterial).map!
  expect(a.geometry).toBe(b.geometry)
  expect(a.material).toBe(b.material)
  expect((b.customDepthMaterial as THREE.MeshDepthMaterial).map).toBe(atlas)
  const release = vi.spyOn(atlas, 'dispose')
  left.dispose()
  expect(release).not.toHaveBeenCalled()
  right.dispose()
  expect(release).toHaveBeenCalledOnce()
  hill.dispose()
})
