import * as THREE from 'three'

export const FOAM_VARIANTS = 7
const STRIDE = 8

// One textured quad per patch. Depth testing hides spray behind the hulls.
export class FoamBatch {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  readonly tint = new THREE.Color()
  width = 1
  height = 1
  private buffer = this.allocate(2048)
  private count = 0

  constructor(pixels: Uint8Array) {
    const atlas = new THREE.DataTexture(pixels, 128, 64 * FOAM_VARIANTS)
    atlas.magFilter = atlas.minFilter = THREE.LinearFilter
    atlas.needsUpdate = true
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { atlas: { value: atlas }, tint: { value: this.tint } },
      vertexShader: `
        attribute vec4 axes;
        attribute vec4 patchInfo;
        varying vec2 vUv;
        varying float opacity;
        void main() {
          vec2 p = patchInfo.xy + mat2(axes.xy, axes.zw) * position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 0., 1.);
          vUv = vec2(uv.x, (patchInfo.z + 1. - uv.y) / ${FOAM_VARIANTS}.0);
          opacity = patchInfo.w;
        }`,
      fragmentShader: `
        uniform sampler2D atlas;
        uniform vec3 tint;
        varying vec2 vUv;
        varying float opacity;
        void main() {
          vec4 foam = texture2D(atlas, vUv);
          gl_FragColor = vec4(foam.rgb * tint, foam.a * opacity);
        }`,
    })
    this.mesh = new THREE.Mesh(this.geometry(), material)
    this.mesh.frustumCulled = false
    this.mesh.position.z = -39
  }

  private allocate(capacity: number) {
    return new THREE.InstancedInterleavedBuffer(new Float32Array(capacity * STRIDE), STRIDE)
      .setUsage(THREE.DynamicDrawUsage)
  }

  private geometry() {
    const geometry = new THREE.InstancedBufferGeometry()
    const quad = new THREE.PlaneGeometry()
    geometry.setIndex(quad.index)
    geometry.setAttribute('position', quad.getAttribute('position'))
    geometry.setAttribute('uv', quad.getAttribute('uv'))
    geometry.setAttribute('axes', new THREE.InterleavedBufferAttribute(this.buffer, 4, 0))
    geometry.setAttribute('patchInfo', new THREE.InterleavedBufferAttribute(this.buffer, 4, 4))
    geometry.instanceCount = 0
    return geometry
  }

  clear() { this.count = 0 }

  add(seed: number, alpha: number, x: number, y: number, angle: number, width: number, height: number) {
    if (this.count === this.buffer.count) {
      const previous = this.buffer
      this.buffer = this.allocate(this.count * 2)
      this.buffer.array.set(previous.array)
      this.mesh.geometry.dispose()
      this.mesh.geometry = this.geometry()
    }
    const data = this.buffer.array
    const i = this.count++ * STRIDE
    const cos = Math.cos(angle), sin = Math.sin(angle)
    data[i] = cos * width
    data[i + 1] = -sin * width
    data[i + 2] = sin * height
    data[i + 3] = cos * height
    data[i + 4] = x - this.width / 2
    data[i + 5] = this.height / 2 - y
    data[i + 6] = seed % FOAM_VARIANTS
    data[i + 7] = alpha
  }

  commit() {
    this.mesh.geometry.instanceCount = this.count
    this.mesh.visible = this.count > 0
    this.buffer.clearUpdateRanges()
    this.buffer.addUpdateRange(0, this.count * STRIDE)
    this.buffer.needsUpdate = true
  }
}
