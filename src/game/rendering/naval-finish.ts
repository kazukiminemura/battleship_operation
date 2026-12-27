import * as THREE from 'three'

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
  const noise = (x: number, y: number) => {
    const n = Math.imul(x + 31, 374761393) ^ Math.imul(y + 7, 668265263)
    return ((Math.imul(n ^ (n >>> 13), 1274126177) >>> 0) / 4294967296)
  }
  const outlet = freeboard * width * .045 / .44
  for (let x = 0; x < width; x++) {
    const u = x / width
    const t = THREE.MathUtils.clamp((u - .60) / .28, 0, 1)
    const deck = length * freeboard * (1 + .14 / .44 * t * t * (3 - 2 * t))
    const port = Math.round((u - .12) / .022)
    const dx = (u - .12 - port * .022) * width
    const wear = noise(port, 43)
    const drain = port >= 0 && port < 34 ? wear ** 2 * Math.exp(-dx * dx / (2 + 11 * wear)) : 0
    const beltTop = freeboard * width * .16 / .44 + (deck / length - freeboard) * width * .5
    const wetHeight = 10 + noise(x, 1) * 5
    const stain = .45 + noise(x, 3)
    const grain = noise(x, 9) * 7
    for (let y = 0; y < height; y++) {
      const depth = (deck - y * length / width) * width / length
      const row = Math.floor(y / 14)
      const joint = (x + row * 29) % 83
      const plate = noise(Math.floor((x + row * 29) / 83), row)
      const seam = y % 14 === 0 || joint === 0
      const belt = u > .16 && u < .84 && y < beltTop
      const wet = Math.max(0, 1 - y / wetHeight)
      const rust = drain && depth > outlet ? drain * Math.exp(-(depth - outlet) / (6 + 19 * wear)) * stain : 0
      const shade = 116 + plate * 9 + noise(x, y) * 7 - (seam ? 12 : 0)
        - (belt ? 19 : 0) - wet * 48 - (depth < 2 ? 28 : 0) - grain
      const i = (y * width + x) * 4
      pixels[i] = shade - rust * 9
      pixels[i + 1] = shade + 10 - rust * 50
      pixels[i + 2] = shade + 16 - rust * 66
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
    let dx = 0, dy = 0
    for (let k = 1; k <= 34; k++) {
      const a = (k * 17) % 31 - 15, b = (k * 13) % 37 + 2
      const slope = Math.cos((a * x + b * y) * Math.PI * 2 / size + k * k) / Math.hypot(a, b)
      dx += a * slope
      dy += b * slope
    }
    const i = (y * size + x) * 4
    pixels[i] = THREE.MathUtils.clamp(128 + Math.round(dx * 4), 0, 255)
    pixels[i + 1] = THREE.MathUtils.clamp(128 + Math.round(dy * 4), 0, 255)
    pixels[i + 2] = pixels[i + 3] = 255
  }
  const map = new THREE.DataTexture(pixels, size, size)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}
