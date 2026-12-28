import * as THREE from 'three'

/** Shared deck edge: +X is the bow, Y is height, Z is beam. */
function hullHalfWidth(u: number, beam: number): number {
  const stern = Math.sqrt(Math.max(0, 1 - Math.pow(1 - Math.min(1, u / 0.22), 2)))
  const bow = Math.pow(Math.sin(Math.min(1, (1 - u) / 0.36) * Math.PI / 2), 0.85)
  return beam * 0.5 * stern * bow
}

/** Raised forecastle and bow sheer shared by hull, deck, railings and weapon seats. */
export function bowSheer(u: number, height: number): number {
  const t = THREE.MathUtils.clamp((u - 0.60) / 0.28, 0, 1)
  return height * 0.14 * t * t * (3 - 2 * t)
}

export function indexedSurface(vertices: number[], indices: number[]) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

const gutterPaint = new THREE.MeshStandardMaterial({ color: 0x727f83, vertexColors: true, roughness: .74, metalness: .18 })

/** Bridge the gap between the inset Blender deck and the top of the shell.
 * Sample the actual deck stations, since the destroyer has a finer bow. */
export function deckWaterway(deck: THREE.BufferGeometry, metres: number) {
  const stations = new Map<number, [number, number]>()
  const pos = deck.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    if (pos.getZ(i) >= 0) stations.set(pos.getX(i), [pos.getY(i), pos.getZ(i)])
  }
  const edge = [...stations].sort(([a], [b]) => a - b)
  const vertices: number[] = [], indices: number[] = [], colors: number[] = []
  // The raised lip rolls down onto the shell. Split the last normal so the
  // tall vertical return cannot pull the bevel's highlight off the edge.
  const section = [[.55, .018, .55], [.47, .024, 1.18], [.18, .024, .58],
    [.105, .105, 1.15], [.054, .105, 1.62], [0, .048, 1.35],
    [0, .048, .81], [0, -.18, .52]] as const
  const stride = section.length
  for (const side of [-1, 1]) {
    for (const [x, [y, half]] of edge) {
      const start = vertices.length / 3
      // The deck edge in build_battleship.py is at 99.2% of the sheer line.
      const beam = half / .992
      for (const [inset, height, shade] of section) {
        const z = beam - Math.min(inset / metres, beam * .42 * inset / .55)
        vertices.push(x, y + height / metres, side * z)
        colors.push(shade, shade, shade)
      }
      if (x === edge[0]![0]) continue
      for (let i = start; i < start + stride - 1; i++) {
        if (i === start + stride - 3) continue
        const k = i - stride
        if (side > 0) indices.push(k, k + 1, i, i, k + 1, i + 1)
        else indices.push(k, i, k + 1, i, i + 1, k + 1)
      }
    }
  }
  const geometry = indexedSurface(vertices, indices)
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  const mesh = new THREE.Mesh(geometry, gutterPaint)
  mesh.name = 'deck-waterway'
  mesh.receiveShadow = true
  return mesh
}

export function navalHull(length: number, beam: number, height: number): THREE.BufferGeometry {
  const vertices: number[] = []
  const indices: number[] = []
  const sections = 64
  const stride = 6
  for (let i = 0; i <= sections; i++) {
    const u = i / sections
    const half = hullHalfWidth(u, beam)
    const deck = height + bowSheer(u, height / 0.44)
    const x = (u - 0.5) * length
    // Cross-section from port deck edge through the keel to starboard.
    vertices.push(
      x, deck, -half,
      x, height * 0.7, -half * 0.98,
      x, 0, -half * 0.91,
      x, 0, half * 0.91,
      x, height * 0.7, half * 0.98,
      x, deck, half,
    )
    if (i === sections) break
    for (let j = 0; j < stride; j++) {
      const a = i * stride + j, b = i * stride + (j + 1) % stride
      indices.push(a, a + stride, b, b, a + stride, b + stride)
    }
  }
  return indexedSurface(vertices, indices)
}
