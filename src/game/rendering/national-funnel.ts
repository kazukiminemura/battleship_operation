import * as THREE from 'three'
import { MountParts } from './mount-parts'
import type { FunnelShape } from '../data/funnel-shape'
import type { DesignedStructure } from '../data/ship-design-layout'
import { MOUNT_BEAM_SCALE, MOUNT_LENGTH_SCALE } from './weapon-model'

type Palette = Record<'hull' | 'metal' | 'dark' | 'armor', THREE.Material>
type Ring = FunnelShape['rings'][number]
type Point = [number, number, number]
const edge = new THREE.MeshStandardMaterial({ color: 0x98a3a4, roughness: .72 })
const kits = new WeakMap<Palette, Map<string, THREE.Group>>()

// Keep the maintenance bands and steam pipes on the casing, even where a
// trunk bends aft or two boiler uptakes merge into one at the upper deck.
function section(rings: Ring[], y: number): Ring {
  const i = rings.findIndex(r => r.y >= y)
  if (i <= 0) return i === 0 ? rings[0]! : rings.at(-1)!
  const a = rings[i - 1]!, b = rings[i]!
  const t = (y - a.y) / (b.y - a.y)
  return { y, outline: a.outline.map(([x, z], j) => {
    const [u, v] = b.outline[j]!
    return [x + (u - x) * t, z + (v - z) * t]
  }) }
}

function extremes({ outline }: Ring) {
  const xs = outline.map(([x]) => x)
  const stern = Math.min(...xs), bow = Math.max(...xs)
  return { stern, bow, length: bow - stern }
}

function rail(ring: Ring, fraction: number) {
  const { stern, length } = extremes(ring)
  const x = stern + fraction * length
  let width = 0
  ring.outline.forEach(([a, b], i) => {
    const [c, d] = ring.outline[(i + 1) % ring.outline.length]!
    if (a === c || x < Math.min(a, c) || x > Math.max(a, c)) return
    width = Math.max(width, b + (x - a) * (d - b) / (c - a))
  })
  return { x, width }
}

function scaled(ring: Ring, ratio: number, y = ring.y): Ring {
  const { stern, bow } = extremes(ring)
  const mid = (stern + bow) / 2
  return { y, outline: ring.outline.map(([x, z]) => [mid + (x - mid) * ratio, z * ratio]) }
}

function build(shape: FunnelShape, m: Palette) {
  const { rings } = shape
  const parts = new MountParts()
  function rod(a: Point, b: Point, radius: number, material: THREE.Material) {
    // The thin rails and ladder rungs meet at their ends. Cap only steam pipes.
    const rail = radius <= .01
    parts.rod(material, a, b, radius, rail ? 4 : 8, rail)
  }
  const reversed = THREE.ShapeUtils.isClockWise(rings[0]!.outline.map(([x, z]) => new THREE.Vector2(x, z)))
  function skin(a: Ring, b: Ring, material: THREE.Material, closed = true) {
    const vertices = [a, b].flatMap(r => r.outline.flatMap(([x, z]) => [x, r.y, z]))
    const n = a.outline.length, indices: number[] = []
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const j = (i + 1) % n
      indices.push(i, i + n, j)
      if (b.outline[i]![0] !== b.outline[j]![0] || b.outline[i]![1] !== b.outline[j]![1]) {
        indices.push(j, i + n, j + n)
      }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    geometry.setIndex(reversed ? indices.reverse() : indices)
    geometry.computeVertexNormals()
    parts.add(material, geometry)
  }

  function inspectionGallery(y: number) {
    // The first point is the bow. Leave the two adjacent segments clear
    // for the ladder and carry the deck round the sides and aft.
    const ring = section(rings, y)
    const inner = { y, outline: ring.outline.slice(1) }
    const ledge = scaled(ring, shape.size === 'large' ? 1.17 : 1.14)
    const outer = { y, outline: ledge.outline.slice(1) }
    const bottom = { ...outer, y: y - .014 }
    skin(inner, bottom, m.armor, false)
    skin(bottom, outer, edge, false)
    skin(outer, inner, m.metal, false)
    const height = y + .052
    const footing = section(rings, y - .065)
    for (let i = 0; i < outer.outline.length; i += 2) {
      const [x, z] = outer.outline[i]!
      const post: Point = [x, height, z]
      rod([x, y, z], post, .006, edge)
      if (i > 0) {
        const [u, v] = outer.outline[i - 2]!
        rod([u, height, v], post, .006, edge)
      }
      if (i % 4 === 0) {
        const [u, v] = footing.outline[i + 1]!
        rod([u, footing.y, v], [x, bottom.y, z], .009, m.metal)
      }
    }
  }

  const lip = rings.at(-1)!
  const cap = shape.cap === 'straight' ? .91 : shape.cap === 'lip' ? .94 : .84
  const casing = [...rings, section(rings, cap)].sort((a, b) => a.y - b.y)
  for (let i = 1; i < casing.length; i++) {
    const a = casing[i - 1]!, b = casing[i]!
    if (a.y < b.y) skin(a, b, a.y >= cap ? m.dark : m.hull)
  }
  // Ventilated deck coaming follows the base ellipse, including its offset.
  const base = scaled(rings[0]!, 1.065)
  const shoulder = { ...base, y: .071 }
  skin(base, shoulder, m.armor)
  skin(shoulder, section(rings, .085), edge)
  const vents = shape.size === 'small' ? 6 : 10
  for (let i = 0; i < vents; i++) {
    const start = .18 + .64 * i / vents
    const a = rail(base, start), b = rail(base, start + .4 / vents)
    for (const side of [-1, 1]) {
      const recess = new THREE.BoxGeometry(Math.hypot(b.x - a.x, b.width - a.width), .044, .009)
      recess.rotateY(-side * Math.atan2(b.width - a.width, b.x - a.x))
      parts.add(m.dark, recess, (a.x + b.x) / 2, .036, side * (a.width + b.width) / 2)
    }
  }
  // The recessed opening and its baffles are visible from above in the dock.
  const rim = scaled(lip, .89)
  const well = scaled(lip, .86, lip.y - .11)
  skin(lip, rim, m.armor)
  skin(rim, well, m.dark)
  skin(well, scaled(well, 0, well.y - .02), m.dark)
  for (let i = 1; i <= shape.dividers; i++) {
    const { x, width } = rail(rim, i / (shape.dividers + 1))
    parts.box(m.armor, .018, .105, width * 2, x, lip.y - .0525, 0)
  }
  const bars = shape.size === 'small' ? 4 : 7
  const { stern, bow, length } = extremes(lip)
  const spacing = length / (bars + 1)
  const aft: Point = [stern + spacing, lip.y + .024, 0]
  const forward: Point = [bow - spacing, lip.y + .024, 0]
  rod([stern, lip.y, 0], aft, .007, m.metal)
  rod(aft, forward, .007, m.metal)
  rod(forward, [bow, lip.y, 0], .007, m.metal)
  for (let i = 1; i <= bars; i++) {
    const { x, width } = rail(lip, i / (bars + 1))
    const crown: Point = [x, lip.y + .024, 0]
    rod([x, lip.y, -width], crown, .006, m.metal)
    rod(crown, [x, lip.y, width], .006, m.metal)
  }
  for (const y of shape.bandHeights) {
    if (y === shape.bandHeights.at(-1)) {
      inspectionGallery(y)
      continue
    }
    const lower = section(rings, y - .006), upper = section(rings, y + .006)
    skin(scaled(lower, 1.045), scaled(upper, 1.045), edge)
    skin(scaled(upper, 1.045), upper, m.metal)
  }
  for (const side of [-1, 1]) {
    // Steam escape pipes with sleeves, strapped to both sides of the trunk.
    for (let i = 0; i < shape.pipes; i++) {
      const end = cap - .04 - .04 * i
      const path = [section(rings, .075), ...rings.filter(r => r.y > .075 && r.y < end), section(rings, end)]
      let previous: Point | undefined
      for (const ring of path) {
        const { x, width } = rail(ring, .5 + (i - (shape.pipes - 1) / 2) * .235)
        const p: Point = [x, ring.y, (width + .015) * side]
        if (previous) rod(previous, p, .017, m.metal)
        previous = p
      }
      const [x, y, z] = previous!
      rod([x, y - .018, z], [x, y, z], .026, edge)
      rod([x, y, z], [x, y + .002, z], .014, m.dark)
    }
  }
  // Access ladder on the forward face. Its rails follow the rake of the stack.
  let last: Point | undefined
  for (let j = 0; j < 10; j++) {
    const y = .1 + j * (cap - .1) / 9
    const x = extremes(section(rings, y)).bow + .017
    rod([x, y, -.07], [x, y, .07], .005, edge)
    if (last) for (const z of [-.07, .07]) rod([last[0], last[1], z], [x, y, z], .007, m.metal)
    last = [x, y, 0]
  }
  const group = parts.build('national-funnel')
  group.userData.hullKind = shape.size === 'small' ? 'destroyer' : 'battleship'
  return group
}

export function nationalFunnel(part: DesignedStructure, shape: FunnelShape, materials: Palette, length: number, beam: number) {
  const cache = kits.get(materials) ?? new Map<string, THREE.Group>()
  kits.set(materials, cache)
  if (!cache.has(part.partId)) cache.set(part.partId, build(shape, materials))
  const funnel = cache.get(part.partId)!.clone()
  const depth = length * part.footprint.length * 2 * MOUNT_LENGTH_SCALE
  const width = beam * part.footprint.beam * 2 * MOUNT_BEAM_SCALE
  funnel.scale.set(depth, depth * shape.height, width)
  return funnel
}
