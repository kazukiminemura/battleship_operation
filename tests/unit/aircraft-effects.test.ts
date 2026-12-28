import { expect, it } from 'vitest'
import { aircraftGeometry, aircraftPose } from '../../src/game/rendering/aircraft-renderer'
import { AircraftEffectsRenderer } from '../../src/game/rendering/aircraft-effects'
import type { AircraftEntity } from '../../src/game/simulation/types'

it('leaves smoke at recorded flight altitudes, records once per tick, fades and resets between sorties', () => {
  const circles: number[][] = []
  const ctx = {
    save() {}, restore() {}, beginPath() {}, fill() {},
    arc(...args: number[]) { circles.push(args) },
    createRadialGradient() { return { addColorStop() {} } },
  } as unknown as CanvasRenderingContext2D
  const renderer = new AircraftEffectsRenderer()
  const plane = { id: 'plane', phase: 'attack', hp: 20, maxHp: 28, destroyed: false, pos: { x: 100, y: 200, z: 150 } } as AircraftEntity
  const w2s = (x: number, y: number): [number, number] => [x, y]
  renderer.render(ctx, [plane], 1, w2s, 2)
  expect(circles).toHaveLength(1)
  expect(circles[0]!.slice(0, 2)).toEqual([100, 50])
  circles.length = 0
  renderer.render(ctx, [plane], 1, w2s, 2)
  expect(circles).toHaveLength(1)
  circles.length = 0
  renderer.render(ctx, [{ ...plane, pos: { x: 120, y: 210, z: 140 } }], 1, w2s, 4)
  expect(circles).toHaveLength(2)
  expect(circles[0]![1]).toBeCloseTo(48.6)
  expect(circles[1]!.slice(0, 2)).toEqual([120, 70])
  circles.length = 0
  renderer.render(ctx, [], 1, w2s, 70)
  expect(circles).toHaveLength(0)
  renderer.render(ctx, [plane], 1, w2s, 72)
  circles.length = 0
  renderer.render(ctx, [], 1, w2s, 0)
  expect(circles).toHaveLength(0)
  renderer.render(ctx, [{ ...plane, hp: 28 }], 1, w2s, 2)
  expect(circles).toHaveLength(0)
})

it('keeps the aircraft silhouette readable when zoomed out without shifting its altitude', () => {
  const plane = { phase: 'attack', angle: 0, pos: { x: 100, y: 200, z: 150 } } as AircraftEntity
  function wingspan(scale: number) {
    const pose = aircraftPose(plane, scale, (x, y) => [x, y], 0, 1)
    expect(pose.y).toBeCloseTo(200 - 150 * scale)
    const mesh = aircraftGeometry('bomber')
    mesh.computeBoundingBox()
    return (mesh.boundingBox!.max.x - mesh.boundingBox!.min.x) * pose.pixelsPerUnit
  }
  expect(wingspan(.025)).toBeGreaterThanOrEqual(16)
  expect(wingspan(.09)).toBeCloseTo(21, 0)
  expect(wingspan(.18)).toBeGreaterThan(wingspan(.09))
})

it('projects the nose along the flight path at different tilts and rolls only while crashing', () => {
  const plane = { phase: 'attack', angle: .52, pos: { x: 100, y: 200, z: 150 } } as AircraftEntity
  for (const tilt of [.3, .8]) {
    const project = (x: number, y: number): [number, number] => [x - y, (x + y) * tilt]
    const pose = aircraftPose(plane, .1, project, 24, tilt)
    expect(-Math.sin(pose.yaw)).toBeCloseTo(Math.cos(plane.angle + Math.PI / 4))
    expect(-Math.cos(pose.yaw)).toBeCloseTo(Math.sin(plane.angle + Math.PI / 4))
    expect(pose.roll).toBe(0)
    const falling = aircraftPose({ ...plane, phase: 'crashing', crashTick: 21 }, .1, project, 24, tilt)
    expect(falling.roll).toBeGreaterThan(0)
    expect(falling.pitch).toBeLessThan(0)
    const prior = aircraftPose(plane, .1, project, 21, tilt)
    expect(falling.spin).toBe(prior.spin)
    expect(pose.spin).not.toBe(prior.spin)
  }
})

it('pitches into a dive and discards the payload on return', () => {
  const plane = { airframe: 'dive', phase: 'attack', angle: 0, pos: { x: 100, y: 200, z: 120 },
    vel: { x: 4, y: 3, z: -5 } } as AircraftEntity
  const pose = aircraftPose(plane, .1, (x, y) => [x, y], 25, 1)
  expect(pose.pitch).toBeCloseTo(-Math.PI / 4)
  expect(pose.loaded).toBe(true)
  expect(aircraftPose({ ...plane, phase: 'return' }, .1, (x, y) => [x, y], 26, 1).loaded).toBe(false)
})

it('loads twelve distinct solid meshes with complete normals and paint', () => {
  const spans = new Set<number>()
  for (const kind of ['bomber', 'heavy', 'attacker', 'fighter', 'torpedo', 'dive', 'rocket',
    'gull', 'twin', 'naval-jet', 'strike-jet', 'flying-wing'] as const) {
    const geometry = aircraftGeometry(kind)
    geometry.computeBoundingBox()
    const bounds = geometry.boundingBox!
    expect(bounds.max.y - bounds.min.y).toBeGreaterThan(1)
    const span = bounds.max.x - bounds.min.x
    spans.add(span)
    const plane = { airframe: kind, phase: 'attack', angle: 0, pos: { x: 0, y: 0, z: 0 } } as AircraftEntity
    expect(aircraftPose(plane, .025, (x, y) => [x, y], 0, 1).pixelsPerUnit * span).toBeGreaterThanOrEqual(16)
    const count = geometry.getAttribute('position').count
    expect(geometry.getAttribute('normal').count).toBe(count)
    expect(geometry.getAttribute('color').count).toBe(count)
    expect(Math.max(...geometry.index!.array)).toBeLessThan(count)
  }
  expect(spans.size).toBe(12)
})
