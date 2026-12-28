import * as THREE from 'three'
import { EffectInstances } from './billow-batch'

// One screen-space quad per streak, in the same logical pixels as the HUD canvas.
export class ImpactSparks {
  private readonly buffer = new EffectInstances(384, 9)
  private readonly viewport = new THREE.Vector2(1, 1)
  private count = 0
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>

  constructor() {
    const geometry = new THREE.InstancedBufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([
      0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0,
    ], 3))
    geometry.setIndex([0, 1, 2, 2, 1, 3])
    geometry.setAttribute('segment', new THREE.InterleavedBufferAttribute(this.buffer, 4, 0))
    geometry.setAttribute('thickness', new THREE.InterleavedBufferAttribute(this.buffer, 1, 4))
    geometry.setAttribute('tint', new THREE.InterleavedBufferAttribute(this.buffer, 4, 5))
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, toneMapped: false,
      uniforms: { viewportSize: { value: this.viewport } },
      vertexShader: `
        uniform vec2 viewportSize;
        attribute vec4 segment, tint;
        attribute float thickness;
        varying vec4 paint;
        varying vec2 local;
        void main() {
          vec2 delta = segment.zw;
          float span = length(delta);
          vec2 axis = span > .001 ? delta / span : vec2(1., 0.);
          vec2 side = vec2(-axis.y, axis.x);
          local = position.xy;
          vec2 pixel = segment.xy + axis * (span * local.x + thickness * (local.x - .5))
                                  + side * local.y * thickness;
          gl_Position = vec4((pixel / viewportSize * 2. - 1.) * vec2(1., -1.), 0., 1.);
          paint = tint;
        }`,
      fragmentShader: `
        varying vec4 paint;
        varying vec2 local;
        void main() {
          float edge = 1. - smoothstep(.12, 1., abs(local.y));
          float trail = smoothstep(0., .62, local.x) * (1. - smoothstep(.8, 1., local.x));
          gl_FragColor = vec4(paint.rgb, paint.a * edge * trail);
        }`,
    })
    this.mesh = new THREE.Mesh(geometry, material)
    this.mesh.name = 'energy-impact-sparks'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 7
    this.mesh.visible = false
  }

  reset(width: number, height: number) {
    this.count = 0
    this.viewport.set(Math.max(1, width), Math.max(1, height))
  }

  get full() { return this.count >= this.buffer.count }

  add(x: number, y: number, dx: number, dy: number, width: number, color: number, alpha: number) {
    if (this.full || alpha <= 0 || width <= 0) return
    const data = this.buffer.array, i = this.count++ * this.buffer.stride
    data[i] = x
    data[i + 1] = y
    data[i + 2] = dx
    data[i + 3] = dy
    data[i + 4] = width
    data[i + 5] = ((color >> 16) & 255) / 255
    data[i + 6] = ((color >> 8) & 255) / 255
    data[i + 7] = (color & 255) / 255
    data[i + 8] = Math.min(1, alpha)
  }

  commit() {
    this.buffer.commit(this.mesh, this.count)
    this.count = 0
  }

  dispose() {
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
