import * as THREE from 'three'

// Emit only designated lamp vertices. The whole pier or runway stays in a
// single opaque draw call, with no additional point lights or shadow maps.
export function navigationLamps(material: THREE.MeshStandardMaterial) {
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute float lamp; varying float glow;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n glow = lamp;')
    shader.fragmentShader = 'varying float glow;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      totalEmissiveRadiance += glow * vColor.rgb;
    `)
  }
  return material
}

// One set of repeating maps for the painted steel and worn concrete in a
// batch. The blue channel carries metalness, green roughness, red relief.
export function harborFinish() {
  const size = 256
  const color = new Uint8Array(size * size * 4)
  const profile = new Uint8Array(color.length)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = 4 * (size * y + x)
      const joint = x % 64 === 0 || y % 128 === 0
      const grain = Math.sin(341 * x + 17 * y) * 4193
      const grit = grain - Math.floor(grain)
      const X = x * Math.PI / 128, Y = y * Math.PI / 128
      const stain = Math.sin(3 * X + Math.sin(5 * Y)) * Math.cos(Y + Math.sin(4 * X))
      const damp = Math.max(0, stain + .29 * grit - .59)
      const value = 220 + 34 * grit - 58 * damp - (joint ? 42 + 31 * grit : 0)
      color[i] = value
      color[i + 1] = value
      color[i + 2] = value - 6 * damp
      color[i + 3] = 255
      profile[i] = joint ? 24 : 138 + 24 * grit
      profile[i + 1] = joint ? 249 : 202 + 34 * grit - 102 * damp
      profile[i + 2] = joint ? 35 : 168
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
  return navigationLamps(new THREE.MeshStandardMaterial({
    vertexColors: true, map, metalnessMap: surface, metalness: .14,
    roughnessMap: surface, bumpMap: surface, bumpScale: .55,
  }))
}

// Project in local metres so the surface follows rotated airfields. Keep
// cylinders' continuous unwrap for the tank walls.
export function siteUV(shape: THREE.BufferGeometry) {
  const pos = shape.getAttribute('position'), normal = shape.getAttribute('normal')
  if (!shape.hasAttribute('uv')) shape.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2))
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
