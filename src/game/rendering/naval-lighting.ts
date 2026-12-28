import * as THREE from 'three'

// Linear HDR radiance in a Y-up lat-long panorama. PMREM filters the sun,
// bright banks of cloud and darker sea separately for each material roughness.
export function marineEnvironment(direction: THREE.Vector3) {
  const w = 512, h = w / 2
  const pixels = new Uint16Array(w * h * 4)
  const sun = direction.clone().normalize()
  const sky = new THREE.Color(.105, .252, .49)
  const sea = new THREE.Color(.012, .046, .066)
  const horizon = new THREE.Color(.78, .92, 1)
  const color = new THREE.Color()
  const half = THREE.DataUtils.toHalfFloat
  for (let y = 0; y < h; y++) {
    const elevation = ((y + .5) / h - .5) * Math.PI
    const vertical = Math.sin(elevation), horizontal = Math.cos(elevation)
    for (let x = 0; x < w; x++) {
      const azimuth = ((x + .5) / w - .5) * Math.PI * 2
      const east = Math.cos(azimuth) * horizontal, north = Math.sin(azimuth) * horizontal
      const cosine = Math.max(0, east * sun.x + vertical * sun.y + north * sun.z)
      color.copy(vertical > 0 ? sky : sea).lerp(horizon,
        Math.exp(-Math.abs(vertical) * (vertical > 0 ? 3.6 : 12)))
      if (vertical > 0) {
        const bank = Math.sin(8 * east + 3 * north + 24 * vertical) + .56 * Math.cos(7 * north - 56 * vertical)
        const cloud = THREE.MathUtils.smoothstep(bank, .12, 1.45) * horizontal ** 3
        color.lerp(horizon, cloud * .65)
        const halo = 1.6 * cosine ** 12 + 18 * cosine ** 320 + 75 * cosine ** 3400
        color.r += halo
        color.g += halo * .85
        color.b += halo * .63
      }
      const i = (y * w + x) * 4
      pixels[i] = half(color.r)
      pixels[i + 1] = half(color.g)
      pixels[i + 2] = half(color.b)
      pixels[i + 3] = half(1)
    }
  }
  const texture = new THREE.DataTexture(pixels, w, h, THREE.RGBAFormat, THREE.HalfFloatType)
  texture.mapping = THREE.EquirectangularReflectionMapping
  texture.magFilter = texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}
