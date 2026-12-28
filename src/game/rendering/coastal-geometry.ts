import * as THREE from 'three'
import { MODEL_UNITS_PER_METRE } from '../data/ship-dimensions'
import { navalPaintFinish, plateUV } from './naval-finish'

type Point = [number, number, number]
type Section = Point[]
const steel = navalPaintFinish(0xffffff)
steel.vertexColors = true

// One indexed buffer per rigid assembly, authored in metres. +X bow, +Y up, +Z starboard.
// Each face keeps its own normal. Silhouettes precede small fittings in the index buffer.
export class CoastalMesh {
  private readonly points: number[] = []
  private readonly indices: number[] = []
  private readonly colors: number[] = []
  private readonly paint = new THREE.Color()
  private tacticalCount?: number

  face(vertices: Section, tint: number) {
    const offset = this.points.length / 3
    this.paint.setHex(tint)
    for (const p of vertices) {
      this.points.push(...p)
      this.colors.push(this.paint.r, this.paint.g, this.paint.b)
    }
    for (let j = 2; j < vertices.length; j++) this.indices.push(offset, offset + j - 1, offset + j)
  }

  // Rings wind around the extrusion axis. Use separate strips for the deck, belt and keel.
  loft(a: Section, b: Section, tint: number | number[], cap = true) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length
      this.face([a[i]!, a[j]!, b[j]!, b[i]!], typeof tint === 'number' ? tint : tint[i]!)
    }
    if (cap && typeof tint === 'number') {
      this.face(a.slice().reverse(), tint)
      this.face(b, tint)
    }
  }

  // Sloped sides, clipped corners and a raked upper rim. Height starts at the base.
  house(color: number, [x, y, z]: Point, [l, h, w]: Point, taper = 1, rake = 0, clip = .16) {
    function frame(u: number, v: number, k: number): Section {
      const a = l * k / 2, b = w * k / 2, c = Math.min(a, b) * clip
      if (!clip) return [[u - a, v, z - b], [u - a, v, z + b], [u + a, v, z + b], [u + a, v, z - b]]
      return [
        [u - a, v, z - b + c], [u - a, v, z + b - c], [u - a + c, v, z + b], [u + a - c, v, z + b],
        [u + a, v, z + b - c], [u + a, v, z - b + c], [u + a - c, v, z - b], [u - a + c, v, z - b],
      ]
    }
    this.loft(frame(x, y, 1), frame(x + rake, y + h, taper), color)
  }

  box(color: number, center: Point, size: Point) {
    this.house(color, center, size, 1, 0, 0)
  }

  rod(color: number, a: Point, b: Point, radius: number, sides = 4, endRadius = radius) {
    const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b)
    const d = end.clone().sub(start).normalize()
    const u = new THREE.Vector3()
    if (Math.abs(d.y) < .99) u.set(0, 1, 0)
    else u.set(1, 0, 0)
    u.cross(d).normalize()
    const v = d.clone().cross(u)
    const first: Section = [], last: Section = []
    for (let i = 0; i < sides; i++) {
      const angle = (i + .5) * Math.PI * 2 / sides
      const p = u.clone().multiplyScalar(Math.cos(angle)).addScaledVector(v, Math.sin(angle))
      first.push(start.clone().addScaledVector(p, radius).toArray())
      last.push(end.clone().addScaledVector(p, endRadius).toArray())
    }
    this.loft(first, last, color, sides > 4)
  }

  finishSilhouette() {
    this.tacticalCount = this.indices.length
  }

  build(name: string) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.points, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    g.setIndex(this.indices)
    g.computeVertexNormals()
    plateUV(g, .12, .16)
    g.scale(MODEL_UNITS_PER_METRE, MODEL_UNITS_PER_METRE, MODEL_UNITS_PER_METRE)
    g.computeBoundingSphere()
    g.userData.tacticalIndexCount = this.tacticalCount ?? this.indices.length
    const mesh = new THREE.Mesh(g, steel)
    mesh.name = name
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  }
}
