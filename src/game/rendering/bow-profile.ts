import type { Object3D } from 'three'
import { shellEnd } from './blender-battleship'

type Point = { x: number; y: number }
export type BowProfile = { angle: number; sides: Point[][]; length: number }

// Cache in the bow's frame. A world-space turn rotates the foam without
// changing its outline. Chart tilt, zoom, flooding or reversing may change it.
const cache = new WeakMap<Object3D, { basis: number[]; direction: number; profile: BowProfile }>()

// The battle camera is orthographic with one screen pixel per scene unit.
// Work in pixels from the waterline tip, with +X pointing aft. Include the
// visible topsides so the near and far edges differ on oblique headings.
export function projectBow(model: Object3D, direction: number): BowProfile | undefined {
  const scale = model.userData.shellScale
  if (!scale) return
  model.updateWorldMatrix(true, false)
  const m = model.matrixWorld.elements
  const angle = Math.atan2(direction * m[1], -direction * m[0])
  const cos = Math.cos(angle), sin = Math.sin(angle)
  const basis = [
    Math.hypot(m[0], m[1]), m[4] * cos - m[5] * sin, -m[5] * cos - m[4] * sin,
    m[8] * cos - m[9] * sin, -m[9] * cos - m[8] * sin,
  ]
  const cached = cache.get(model)
  if (cached?.direction === direction && basis.every((v, i) => Math.abs(v - cached.basis[i]!) < 1e-9)) {
    if (cached.profile.angle !== angle) cached.profile = { ...cached.profile, angle }
    return cached.profile
  }
  const length = model.userData.waterlineLength * Math.hypot(m[0], m[1])
  const vertices: { x: number; y: number; z: number }[] =
    model.userData.shellEnds?.[direction] ?? shellEnd(model.userData.historicalClass, direction)
  const points = vertices.map(v => {
    const x = v.x * scale[0] - direction * model.userData.waterlineLength / 2
    const y = v.y * scale[1], z = v.z * scale[2]
    const dx = x * m[0] + y * m[4] + z * m[8]
    const dy = -(x * m[1] + y * m[5] + z * m[9])
    return { x: dx * cos + dy * sin, y: dy * cos - dx * sin }
  })
  points.sort((a, b) => a.x - b.x || a.y - b.y)
  const sides = [-1, 1].map(sign => {
    const edge: Point[] = []
    for (const p of points) {
      while (edge.length >= 2) {
        const a = edge[edge.length - 2]!, b = edge[edge.length - 1]!
        if (sign * ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) < 0) break
        edge.pop()
      }
      edge.push(p)
    }
    return edge
  })
  const profile = { angle, sides, length }
  cache.set(model, { basis, direction, profile })
  return profile
}
