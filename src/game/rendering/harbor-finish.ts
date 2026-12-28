import * as THREE from 'three'

// One set of repeating maps for the painted steel and worn concrete in a
// batch. The blue channel carries metalness, green roughness, red relief.
export function harborFinish() {
  const size = 256
  const color = new Uint8Array(size * size * 4)
  const profile = new Uint8Array(color.length)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = 4 * (size * y + x)
      const joint = x % 64 < 2 || y % 128 < 2
      const grain = Math.sin(341 * x + 17 * y) * 4193
      const grit = grain - Math.floor(grain)
      const stain = Math.sin(x * Math.PI / 32) * Math.cos(y * Math.PI / 64)
      const value = 219 + 28 * grit + 10 * stain - (joint ? 69 : 0)
      color[i] = value
      color[i + 1] = value
      color[i + 2] = value - 4
      color[i + 3] = 255
      profile[i] = joint ? 24 : 138 + 24 * grit
      profile[i + 1] = joint ? 249 : 193 + 35 * grit + 12 * stain
      profile[i + 2] = joint ? 35 : 210
      profile[i + 3] = 255
    }
  }
  function tile(data: Uint8Array) {
    const map = new THREE.DataTexture(data, size, size)
    map.wrapS = map.wrapT = THREE.RepeatWrapping
    map.magFilter = THREE.LinearFilter
    map.minFilter = THREE.LinearMipmapLinearFilter
    map.generateMipmaps = map.needsUpdate = true
    return map
  }
  const map = tile(color), surface = tile(profile)
  map.colorSpace = THREE.SRGBColorSpace
  return new THREE.MeshStandardMaterial({
    vertexColors: true, map, metalnessMap: surface, metalness: .14,
    roughnessMap: surface, bumpMap: surface, bumpScale: .32,
  })
}

// Project in local metres so the surface follows rotated airfields. Keep
// cylinders' continuous unwrap for the tank walls.
export function siteUV(shape: THREE.BufferGeometry) {
  const pos = shape.getAttribute('position'), normal = shape.getAttribute('normal')
  const uv = shape.getAttribute('uv')
  if (shape instanceof THREE.CylinderGeometry && shape.parameters.radialSegments > 3) {
    const { radiusTop, height } = shape.parameters
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, uv.getX(i) * Math.ceil(2 * Math.PI * radiusTop / 140), uv.getY(i) * height / 140)
    }
    return
  }
  for (let i = 0; i < pos.count; i++) {
    const side = Math.abs(normal.getX(i)) > .65
    const horizontal = Math.abs(normal.getZ(i)) > .65
    uv.setXY(i, (side ? pos.getY(i) : pos.getX(i)) / 140, (horizontal ? pos.getY(i) : pos.getZ(i)) / 140)
  }
}
