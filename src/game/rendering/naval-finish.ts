import * as THREE from 'three'

function noise(x: number, y: number) {
  const n = Math.imul(x + 31, 374761393) ^ Math.imul(y + 7, 668265263)
  return (Math.imul(n ^ (n >>> 13), 1274126177) >>> 0) / 4294967296
}

// UVs are metres along and across the weather deck. Stagger the plank butts
// and vary the shade of each board, including the one crossing the tile seam.
export function weatherDeckFinish(timber: boolean) {
  const width = 1024, height = 512
  const pixels = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y / (timber ? 16 : 128))
    const offset = timber ? row % 4 * 64 + Math.floor(noise(row, 2) * 25) : row % 2 * 256
    const fibre = (noise(y, 8) - .5) * 9
    for (let x = 0; x < width; x++) {
      const u = (x + offset) % width
      const grain = (noise(x, y) - .5) * 12
      const i = (y * width + x) * 4
      if (timber) {
        const board = noise(u >> 8, row) - .5
        const joint = y % 16 === 0 || u % 256 < 2
        const shade = board * 33 + grain + fibre + (noise(u >> 5, y) - .5) * 6 - (joint ? 56 : 0)
        pixels[i] = 161 + shade
        pixels[i + 1] = 138 + shade
        pixels[i + 2] = 107 + shade - board * 8
      } else {
        const seam = y % 128 < 2 || u % 512 < 2
        const tread = (x + (y & 8)) % 16 < 2 && y % 8 < 5
        const shade = 91 + noise(u >> 9, row) * 12 + grain + (tread ? 19 : 0) - (seam ? 31 : 0)
        pixels[i] = shade
        pixels[i + 1] = shade + 12
        pixels[i + 2] = shade + 16
      }
      pixels[i + 3] = 255
    }
  }
  const map = new THREE.DataTexture(pixels, width, height)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.repeat.set(1 / 20, 1 / 6.4)
  map.colorSpace = THREE.SRGBColorSpace
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.anisotropy = 8
  map.generateMipmaps = true
  map.needsUpdate = true
  return new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: timber ? .0015 : .002,
    roughness: timber ? .91 : .71, metalness: timber ? 0 : .19 })
}

/** Deterministic, tileable painted-steel surface. No network textures required. */
export function navalFinishTexture(): THREE.DataTexture {
  const size = 256, data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const row = Math.floor(y / 64)
    const joint = (x + row % 2 * 64) % 128
    const seam = y % 64 < 1 || joint < 1
    const grain = ((Math.imul(x + 37, 374761393) ^ Math.imul(y + 19, 668265263)) >>> 0) % 11
    const streak = ((Math.sin(x * .19634954) + 1) / 2) ** 24 * (y % 64) / 64
    const shade = Math.round(230 + grain - (seam ? 19 : 0) - streak * 13)
    const i = (y * size + x) * 4
    data[i] = shade; data[i + 1] = shade; data[i + 2] = shade; data[i + 3] = 255
  }
  const texture = new THREE.DataTexture(data, size, size)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(1.5, 2)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true; texture.needsUpdate = true
  return texture
}

// One continuous broadside from stern to bow. Height is in Blender model units.
export function broadsideFinish(length: number, freeboard: number): THREE.DataTexture {
  const width = 2048, height = 96
  const pixels = new Uint8Array(width * height * 4)
  const outlet = freeboard * width * .045 / .44
  const hawseDepth = .129 * width / length // Anchor opening below the deck in build_battleship.py
  for (let x = 0; x < width; x++) {
    const u = x / width
    const t = THREE.MathUtils.clamp((u - .60) / .28, 0, 1)
    const deck = length * freeboard * (1 + .14 / .44 * t * t * (3 - 2 * t))
    const port = Math.round((u - .12) / .022)
    const dx = (u - .12 - port * .022) * width
    const wear = noise(port, 43)
    const drain = port >= 0 && port < 34 ? wear ** 2 * Math.exp(-dx * dx / (2 + 11 * wear)) : 0
    const beltTop = freeboard * width * .16 / .44 + (deck / length - freeboard) * width * .5
    const wetHeight = 9 + noise(x, 1) * 3 + 2 * Math.sin(u * 45)
    const stain = .45 + noise(x, 3)
    const grain = noise(x, 9) * 5 + noise(x >> 3, 10) * 4
    const hawse = Math.exp(-(((u - .925) * width / 10) ** 2))
    const marks = Math.min(Math.abs(u - .071), Math.abs(u - .925)) * width
    for (let y = 0; y < height; y++) {
      const depth = (deck - y * length / width) * width / length
      const row = Math.floor(y / 14)
      const joint = (x + row * 29) % 83
      const plate = noise(Math.floor((x + row * 29) / 83), row)
      const seam = y % 14 === 0 || joint === 0
      const belt = u > .16 && u < .84 && y < beltTop
      const wet = Math.max(0, 1 - y / wetHeight)
      const streak = drain && depth > outlet ? drain * Math.exp(-(depth - outlet) / (6 + 19 * wear)) : 0
      const anchor = depth > hawseDepth ? hawse * .78 * Math.exp(-(depth - hawseDepth) / 22) : 0
      const rust = (streak + anchor) * stain
      const graduation = y > 1 && y < 17 && y % 3 === 0 && marks < (y % 6 === 0 ? 3 : 1.5)
      const shade = 105 + plate * 12 + noise(x, y) * 8 - (seam ? 10 : 0)
        - (belt ? 16 : 0) - wet * 40 - (depth < 2 ? 28 : 0) - grain + (graduation ? 95 : 0)
      const i = (y * width + x) * 4
      pixels[i] = shade + rust * 9
      pixels[i + 1] = shade + 13 - rust * 45
      pixels[i + 2] = Math.max(0, shade + 21 - rust * 72)
      pixels[i + 3] = 255
    }
  }
  const map = new THREE.DataTexture(pixels, width, height)
  map.repeat.set(1 / length, width / (length * height))
  map.offset.x = .5
  map.colorSpace = THREE.SRGBColorSpace
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.anisotropy = 4
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

/** Periodic wave slopes for the designer's animated reflection shader. */
export function seaNormals(): THREE.DataTexture {
  const size = 128
  const pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    // Keep low-frequency ripples when the finer slopes are mipmapped away
    // near the horizon. Skew the wave fronts away from the camera axes.
    const swell = Math.cos((x * 2 + y * 3) * Math.PI * 2 / size)
    const cross = Math.cos((x * 5 - y * 2) * Math.PI * 2 / size)
    let dx = .8 * swell + 1.1 * cross, dy = 1.2 * swell - .44 * cross
    for (let k = 1; k <= 34; k++) {
      const a = (k * 17) % 31 - 15, b = (k * 13) % 37 + 2
      const slope = Math.cos((a * x + b * y) * Math.PI * 2 / size + k * k) / Math.hypot(a, b)
      dx += a * slope
      dy += b * slope
    }
    const i = (y * size + x) * 4
    pixels[i] = THREE.MathUtils.clamp(128 + Math.round(dx * 3.5), 0, 255)
    pixels[i + 1] = THREE.MathUtils.clamp(128 + Math.round(dy * 3.5), 0, 255)
    pixels[i + 2] = pixels[i + 3] = 255
  }
  const map = new THREE.DataTexture(pixels, size, size)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.anisotropy = 4
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}
