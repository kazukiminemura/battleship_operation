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

/** Small repeatable timber texture, shared by every ship, including headless rendering. */
export function timberTexture(): THREE.DataTexture {
  const size = 256
  const pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    const plank = Math.floor(y / 16)
    for (let x = 0; x < size; x++) {
      const seam = y % 16 === 0 || (x + (plank % 3) * 79) % 128 === 0
      const grain = Math.sin(x * 0.14 + Math.sin(y * 2.7) * 3) * 3
      const shade = seam ? -35 : grain + Math.sin(plank * 17) * 9
      const n = (y * size + x) * 4
      pixels[n] = 155 + shade; pixels[n + 1] = 132 + shade; pixels[n + 2] = 96 + shade; pixels[n + 3] = 255
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(1.4, 2)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}
