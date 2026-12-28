import * as THREE from 'three'
import { EffectInstances } from './billow-batch'
import type { Vec3 } from '../simulation/types'

export const shower = { water: 0, fan: 1, muzzle: 2, steel: 3, rail: 4 } as const
const particles = 72
const budget = 56

// One instance represents a complete shower. The GPU evaluates both ends of
// each short streak at the current simulation time, including gravity and drag.
function streamGeometry() {
  const geometry = new THREE.InstancedBufferGeometry()
  const corners: number[] = [], drift: number[] = [], indices: number[] = []
  for (let i = 0; i < particles; i++) {
    const u = Math.sin(i * 47.7) * .5 + .5
    const v = Math.sin(i * 29.3 + 1) * .5 + .5
    const w = Math.cos(i * 13.1) * .5 + .5
    for (let j = 0; j < 4; j++) {
      corners.push(j & 1 ? 1 : -1, j < 2 ? 0 : 1, i / particles)
      drift.push(u, v, w)
    }
    const k = 4 * i
    indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3)
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3))
  geometry.setAttribute('drift', new THREE.Float32BufferAttribute(drift, 3))
  geometry.setIndex(indices)
  return geometry
}

export class SprayBatch {
  private readonly buffer = new EffectInstances(budget, 11)
  private readonly night = { value: 0 }
  private count = 0
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>

  constructor() {
    const geometry = streamGeometry()
    geometry.setAttribute('centre', new THREE.InterleavedBufferAttribute(this.buffer, 4, 0))
    geometry.setAttribute('flight', new THREE.InterleavedBufferAttribute(this.buffer, 4, 4))
    geometry.setAttribute('axis', new THREE.InterleavedBufferAttribute(this.buffer, 3, 8))
    geometry.instanceCount = 0
    this.mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      transparent: true, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false,
      toneMapped: false, uniforms: { night: this.night },
      vertexShader: `
        attribute vec3 drift, axis;
        attribute vec4 centre, flight;
        varying vec4 paint;
        varying vec2 local;
        uniform float night;
        const float tau = 6.2831853;
        void main() {
          float kind = flight.x, progress = flight.y, seed = flight.z;
          bool rail = kind > 3.5;
          bool hot = kind > 1.5 && !rail;
          bool jet = hot && kind < 2.5;
          bool front = jet && position.z < .5;
          float u = drift.x, v = drift.y, w = drift.z;
          float t = front ? progress : (progress - w * .105) / (.53 + .46 * u);
          float angle = seed + (front ? 2. * tau : 172.8) * position.z;
          vec3 ray = vec3(cos(angle), sin(angle), 0.);
          vec3 offset, velocity;
          float width = max(.58 / flight.w, centre.w * (.0026 + .009 * v));
          if (jet) {
            vec3 side = normalize(vec3(-axis.y, axis.x, 0.) + vec3(.0001,0.,0.));
            vec3 up = cross(axis, side);
            ray = side * ray.x + up * ray.y;
            if (front) {
              float radius = .145 + .59 * sqrt(max(.0, t));
              offset = axis * (.085 + t * .36) + radius * ray;
              velocity = (up * cos(angle) - side * sin(angle)) * radius * tau / 36.;
              width *= 1.75;
              paint = vec4(.96,.98,1., .22 * (.49 + .51 * w));
            } else {
              vec3 launch = axis * (.48 + .62 * u) + ray * (.16 + .38 * v);
              offset = launch * t * (1.48 - .48 * t);
              velocity = launch * (.038 + .073 * (1. - t));
              paint = vec4(1.,.72 + .23 * w,.32 + .4 * w,.61);
            }
          } else {
            float peak = (rail ? 4.1 : kind < .5 ? 2.46 : hot ? .95 : 1.26) * (.14 + .86 * u * u);
            float range = (rail ? 2.6 - 1.75 * u : kind < .5 ? 1.56 : 2.12) * (.32 + .68 * v);
            offset = ray * range * t * (1.38 - .38 * t);
            offset.z += 4. * peak * t * (1. - t);
            velocity = ray * range * (1.38 - .76 * t);
            velocity.z += 4. * peak * (1. - 2. * t);
            velocity *= hot ? .065 : .012 + .013 * w;
            vec3 water = mix(vec3(.88,.98,1.), vec3(.41,.61,.82), night);
            vec3 steel = mix(vec3(1.,.71,.25),vec3(.15,.09,.06),smoothstep(.04,.58,t));
            paint = vec4(hot ? steel : water, .51 + .38 * w);
          }
          paint.a *= smoothstep(0.,.04,t) * (1. - smoothstep(front ? .08 : .54, 1., t));
          vec4 eye = modelViewMatrix * vec4(centre.xyz + offset * centre.w, 1.);
          vec3 lengthView = mat3(modelViewMatrix) * velocity * centre.w;
          vec2 right = normalize(vec2(-lengthView.y, lengthView.x) + vec2(.00001));
          eye.xyz += lengthView * (position.y - .5);
          eye.xy += right * width * position.x * (.64 + .36 * position.y);
          local = position.xy;
          gl_Position = projectionMatrix * eye;
          if (t <= 0. || t >= 1.) gl_Position = vec4(2.,2.,2.,1.);
        }`,
      fragmentShader: `
        varying vec4 paint;
        varying vec2 local;
        void main() {
          float a = (1. - local.x * local.x) * smoothstep(.0,.6,local.y);
          gl_FragColor = vec4(paint.rgb, paint.a * a);
        }`,
    }))
    this.mesh.name = 'ballistic-spray-and-sparks'
    this.mesh.renderOrder = 5
    this.mesh.frustumCulled = false
  }

  begin(night: boolean) {
    this.night.value = Number(night)
    this.count = 0
  }

  add(kind: number, pos: Vec3, radius: number, t: number, seed: number, scale: number, axis?: Vec3) {
    if (this.count === budget || t <= 0 || t >= 1) return
    const data = this.buffer.array, i = this.count++ * this.buffer.stride
    data[i] = pos.x
    data[i + 1] = -pos.y
    data[i + 2] = Math.max(1, pos.z)
    data[i + 3] = radius
    data[i + 4] = kind
    data[i + 5] = t
    data[i + 6] = seed % (2 * Math.PI)
    data[i + 7] = scale
    data[i + 8] = axis?.x ?? 0
    data[i + 9] = -(axis?.y ?? 0)
    data[i + 10] = axis?.z ?? 0
  }

  commit() {
    this.buffer.commit(this.mesh, this.count)
  }
}
