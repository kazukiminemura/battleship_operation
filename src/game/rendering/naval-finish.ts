import * as THREE from 'three'

function noise(x: number, y: number) {
  const n = Math.imul(x + 31, 374761393) ^ Math.imul(y + 7, 668265263)
  return (Math.imul(n ^ (n >>> 13), 1274126177) >>> 0) / 4294967296
}

// Keep pigment separate from relief. Paint, draft marks and rust don't raise
// the plating. R stores height during generation, G is Three's roughness.
class ShipSurface {
  readonly albedo: Uint8Array
  readonly profile: Uint8Array

  constructor(private width: number, private height: number) {
    this.albedo = new Uint8Array(width * height * 4).fill(255)
    this.profile = new Uint8Array(width * height * 2)
  }

  finish(repeatX: number, repeatY: number, metalness: number, clampOffset?: number) {
    const { width, height, profile } = this
    const clamp = clampOffset !== undefined
    const normals = new Uint8Array(width * height * 4)
    // Tangent space keeps the strength independent of the different model
    // scales in the dock and in combat. Wrap the neighbours on tile edges.
    for (let y = 0; y < height; y++) {
      const below = y > 0 ? y - 1 : clamp ? 0 : height - 1
      const above = y < height - 1 ? y + 1 : clamp ? y : 0
      for (let x = 0; x < width; x++) {
        const left = x > 0 ? x - 1 : clamp ? 0 : width - 1
        const right = x < width - 1 ? x + 1 : clamp ? x : 0
        const dx = profile[2 * (y * width + left)]! - profile[2 * (y * width + right)]!
        const dy = profile[2 * (below * width + x)]! - profile[2 * (above * width + x)]!
        const k = 127 / Math.sqrt(127 ** 2 + dx * dx + dy * dy)
        const i = 4 * (y * width + x)
        normals[i] = 128 + Math.round(k * dx)
        normals[i + 1] = 128 + Math.round(k * dy)
        normals[i + 2] = 128 + Math.round(k * 127)
        normals[i + 3] = 255
      }
    }
    const texture = (data: Uint8Array, format: THREE.PixelFormat = THREE.RGBAFormat) => {
      const map = new THREE.DataTexture(data, width, height, format)
      if (clamp) map.offset.x = clampOffset
      else map.wrapS = map.wrapT = THREE.RepeatWrapping
      map.repeat.set(repeatX, repeatY)
      map.magFilter = THREE.LinearFilter
      map.minFilter = THREE.LinearMipmapLinearFilter
      map.anisotropy = 4
      map.generateMipmaps = true
      map.needsUpdate = true
      return map
    }
    const map = texture(this.albedo)
    map.colorSpace = THREE.SRGBColorSpace
    return new THREE.MeshStandardMaterial({
      map, normalMap: texture(normals), roughnessMap: texture(profile, THREE.RGFormat), metalness,
    })
  }
}

// UVs are metres along and across the weather deck. Stagger the plank butts
// and vary the shade of each board, including the one crossing the tile seam.
export function weatherDeckFinish(timber: boolean) {
  const width = 1024, height = 512
  const surface = new ShipSurface(width, height)
  const { albedo: pixels, profile } = surface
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
        const grainLine = (noise(u >> 5, y) - .5) * 12 + fibre
        const shade = board * 37 + grain + grainLine - (joint ? 58 : 0)
        pixels[i] = 155 + shade
        pixels[i + 1] = 136 + shade
        pixels[i + 2] = 112 + shade - board * 10
        profile[i / 2] = 80 + grainLine * .46 + board * 6 - (joint ? 30 : 0)
        profile[i / 2 + 1] = 194 + board * 42 + grainLine * 2 + (joint ? 16 : 0)
      } else {
        const seam = y % 128 < 2 || u % 512 < 2
        const tread = (x + (y & 8)) % 16 < 2 && y % 8 < 5
        const plate = noise(u >> 9, row)
        const shade = 88 + plate * 14 + grain + (tread ? 15 : 0) - (seam ? 24 : 0)
        pixels[i] = shade
        pixels[i + 1] = shade + 12
        pixels[i + 2] = shade + 16
        profile[i / 2] = 80 + grain * .3 + (tread ? 21 : 0) - (seam ? 17 : 0)
        profile[i / 2 + 1] = 161 + plate * 38 + grain - (tread ? 47 : 0)
      }
    }
  }
  return surface.finish(1 / 20, 1 / 6.4, timber ? 0 : .09)
}

// Smooth, periodic variation in the topcoat, independent of lighting.
function mottling(x: number, y: number) {
  const u = x >> 4, v = y >> 4
  const nextU = (u + 1) % 16, nextV = (v + 1) % 16
  const line = (r: number) => THREE.MathUtils.lerp(noise(u, r), noise(nextU, r), (x % 16) / 16)
  return THREE.MathUtils.lerp(line(v), line(nextV), (y % 16) / 16) - .5
}

function paintedSteel() {
  const size = 256, surface = new ShipSurface(size, size)
  const { albedo: data, profile } = surface
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const row = Math.floor(y / 64)
    const joint = (x + row % 2 * 64) % 128
    const seam = y % 64 === 0 || joint === 0
    const weld = y % 64 === 1 || joint === 1
    const grain = noise(x, y) * 9
    const streak = noise(x, row) ** 6 * (y % 64) / 64
    const wear = mottling(x, y)
    const plate = noise((x + row % 2 * 64) >> 7, row)
    // Raised weld beads catch light. Occasional scuffs polish the paint
    // beside a join, with short oxide trails just below the damaged spots.
    const chip = noise(x, row + 170) > .86 && wear > .04
    const oxide = chip ? (y % 64 === 0 ? .8 : Math.max(0, (y % 64 - 43) / 21) * .58) : 0
    const exposed = weld && noise(x, y) > .71
    const shade = exposed ? 246 : Math.round(220 + grain + 12 * plate + wear * 24 - (seam ? 31 : 0) - streak * 25)
    const i = (y * size + x) * 4
    data[i] = shade - oxide * 24
    data[i + 1] = shade - oxide * 96
    data[i + 2] = shade - oxide * 139
    profile[i / 2] = 80 + grain * .55 - (seam ? 16 : 0) + (weld ? 10 + grain : 0)
    profile[i / 2 + 1] = exposed ? 112 : Math.min(255, 163 + plate * 30 + grain + streak * 19 - wear * 45 + oxide * 30)
  }
  return surface.finish(1.5, 2, .05)
}

// Shared by the original Blender kits and metre-based extended tubes.
// The muzzle is at u=0, independent of the assembled gun's calibre and length.
export function gunTubeFinish() {
  const width = 256, height = 64
  const surface = new ShipSurface(width, height)
  const { albedo, profile } = surface
  for (let y = 0; y < height; y++) {
    const run = noise(y >> 2, 41) * 5 + noise(y, 13) * 4
    for (let x = 0; x < width; x++) {
      const grain = noise(x, y)
      const soot = Math.exp(-x / (8 + run)) * (.88 + grain * .12)
      const rim = x === 0 || x === 3
      const shade = 222 + grain * 10 + run - soot * 151 + (rim ? 35 : 0)
      const i = (y * width + x) * 4
      albedo[i] = shade + soot * 13
      albedo[i + 1] = shade
      albedo[i + 2] = shade - soot * 9
      profile[i / 2] = 80 + grain * 3 + (rim ? 11 : 0)
      profile[i / 2 + 1] = rim ? 121 : 147 + grain * 17 + soot * 69
    }
  }
  return surface.finish(1, 1, .24, 0)
}

const topcoat = paintedSteel()
export function navalPaintFinish(color: THREE.ColorRepresentation) {
  const paint = topcoat.clone()
  paint.color.set(color)
  return paint
}

// Project onto the dominant plane of each plate once, on the rigid template.
// The seams then follow the turret as it turns instead of sliding over it.
export function plateUV(geometry: THREE.BufferGeometry, horizontal: number, vertical: number) {
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const uv = new THREE.BufferAttribute(new Float32Array(position.count * 2), 2)
  for (let i = 0; i < position.count; i++) {
    const nx = Math.abs(normal.getX(i)), ny = Math.abs(normal.getY(i)), nz = Math.abs(normal.getZ(i))
    const top = ny >= nx && ny >= nz
    const u = !top && nx > nz ? position.getZ(i) : position.getX(i)
    const v = top ? position.getZ(i) * horizontal : position.getY(i) * vertical
    uv.setXY(i, u * horizontal + .1, v + .025)
  }
  geometry.setAttribute('uv', uv)
}

// One continuous broadside from stern to bow. Height is in Blender model units.
export function broadsideFinish(length: number, freeboard: number) {
  const width = 2048, height = 96
  const surface = new ShipSurface(width, height)
  const { albedo: pixels, profile } = surface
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
      // Salt dries just above the wet boot stripe. Chips expose oxides at
      // plate edges, independent of the streaks below scuppers and anchors.
      const grit = noise(x, y)
      const chip = seam && noise(x >> 2, row + 56) > .86 && grit > .32
      const rust = Math.min(1.4, (streak + anchor) * stain + (chip ? .44 : 0))
      const salt = Math.max(0, 1 - Math.abs(y - wetHeight - 1) / 3) * (4 + 14 * grit)
      const graduation = y > 1 && y < 17 && y % 3 === 0 && marks < (y % 6 === 0 ? 3 : 1.5)
      const shade = 103 + plate * 16 + grit * 8 - (seam ? 12 : 0)
        - (belt ? 12 : 0) - wet * 34 - grain + (graduation ? 95 : salt)
      const i = (y * width + x) * 4
      pixels[i] = shade + rust * 9
      pixels[i + 1] = shade + 13 - rust * 45
      pixels[i + 2] = Math.max(0, shade + 21 - rust * 72)
      profile[i / 2] = 80 + grit * 4 + plate * 6 - (seam ? 15 : 0)
      profile[i / 2 + 1] = 165 + plate * 29 + grit * 9 - wet * 98 + Math.min(1, rust) * 33 + salt
    }
  }
  return surface.finish(1 / length, width / (length * height), .065, .5)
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
