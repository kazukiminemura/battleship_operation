import * as THREE from 'three'

// Periodic turbulence shared by the flame fronts, condensing spray and smoke.
function turbulence() {
  const n = 128, data = new Uint8Array(n * n)
  const smooth = (t: number) => t * t * (3 - 2 * t)
  for (let step = 32; step >= 1; step /= 2) {
    const count = n / step
    const grid = Float32Array.from({ length: count ** 2 }, (_, i) => {
      const r = Math.sin(i * 127.1 + step * 311.7) * 43758.5453
      return (r - Math.floor(r)) * 122 * (step / 32) ** .88
    })
    const sample = (i: number, j: number) => grid[(j % count) * count + i % count]!
    for (let i = 0; i < n * n; i++) {
      const x = i % n / step, y = Math.floor(i / n) / step
      const a = Math.floor(x), b = Math.floor(y)
      const u = smooth(x - a), v = smooth(y - b)
      const row = (k: number) => sample(a, k) * (1 - u) + sample(a + 1, k) * u
      data[i] = Math.min(255, data[i]! + row(b) * (1 - v) + row(b + 1) * v)
    }
  }
  const map = new THREE.DataTexture(data, n, n, THREE.RedFormat)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.generateMipmaps = map.needsUpdate = true
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  return map
}

// Upload only the active prefix of each frame's smoke, spray and tracer data.
export class EffectInstances extends THREE.InstancedInterleavedBuffer {
  constructor(capacity: number, stride: number) {
    super(new Float32Array(capacity * stride), stride)
    this.setUsage(THREE.DynamicDrawUsage)
  }

  commit(mesh: THREE.Mesh<THREE.InstancedBufferGeometry>, count: number) {
    mesh.geometry.instanceCount = count
    mesh.visible = count > 0
    if (!count) return
    this.clearUpdateRanges()
    this.addUpdateRange(0, count * this.stride)
    this.needsUpdate = true
  }
}

const capacity = 2048
export const puff = { soot: 0, fire: 1, powder: 2, steam: 3, ember: 4, glow: 5, deckFlame: 6 } as const

// World-space particles use the same depth buffer as the hull and sea.
// The budget is per frame, not per ship. A salvo adds no new draw calls.
export class BillowBatch {
  private readonly buffer = new EffectInstances(capacity, 8)
  private readonly time = { value: 0 }
  private readonly night = { value: 0 }
  private count = 0
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>

  constructor() {
    const quad = new THREE.PlaneGeometry(2, 2)
    const geometry = new THREE.InstancedBufferGeometry()
    geometry.setIndex(quad.index)
    geometry.setAttribute('position', quad.getAttribute('position'))
    geometry.setAttribute('originRadius', new THREE.InterleavedBufferAttribute(this.buffer, 4, 0))
    geometry.setAttribute('plume', new THREE.InterleavedBufferAttribute(this.buffer, 4, 4))
    geometry.instanceCount = 0
    const material = new THREE.ShaderMaterial({
      depthWrite: false, transparent: true, toneMapped: false,
      uniforms: { smokeNoise: { value: turbulence() }, time: this.time, night: this.night },
      vertexShader: `
        attribute vec4 originRadius;
        attribute vec4 plume;
        varying vec2 coord;
        varying vec4 params;
        void main() {
          vec4 eye = modelViewMatrix * vec4(originRadius.xyz, 1.);
          coord = position.xy;
          params = plume;
          eye.xy += coord * originRadius.w * vec2(1., plume.w);
          // Anchor the bottom edge to the rolling deck while the tips rise.
          if (plume.x > 5.5) {
            eye.y += originRadius.w * plume.w * .92;
            eye.z += originRadius.w * .55;
          }
          gl_Position = projectionMatrix * eye;
        }
      `,
      fragmentShader: `
        varying vec2 coord;
        varying vec4 params;
        uniform float time, night;
        uniform sampler2D smokeNoise;
        void main() {
          vec2 uv = coord;
          if (params.x > 5.5) {
            float h = uv.y * .5 + .5;
            float seed = params.y;
            // Advect folded sheets through a slower rising curl field.
            vec2 p = vec2(uv.x * .35 + seed, h * .52 - time * .47);
            float curl = texture2D(smokeNoise, p).r - .46;
            float bend = h * (.24 * sin(time * 5. + seed * 3. - h * 5.) + 1.8 * curl);
            float x = uv.x - bend;
            vec2 q = vec2(x, h - time * 1.17);
            float folds = texture2D(smokeNoise, q * vec2(.76,.49) + seed + curl * .4).r;
            float wisps = texture2D(smokeNoise, q * vec2(2.2,1.4) + folds * .4 + seed).r;
            float fuel = .82 - h - abs(x) * 1.16 + (folds - .46) * 1.41 + (wisps - .46) * .5;
            float rim = 1. - smoothstep(.01,.15,abs(fuel - .12));
            float heat = clamp(.89 - h * .87 + .65 * fuel + rim * .22 - folds * .47, 0., 1.);
            vec3 fire = mix(vec3(.87,.18,.018),vec3(1.,.58,.055),smoothstep(.05,.63,heat));
            fire = mix(fire,vec3(1.,.98,.71),smoothstep(.57,.98,heat));
            float alpha = smoothstep(-.08,.17,fuel) * (1. - smoothstep(.57,.99,h));
            alpha *= smoothstep(.01,.14,h + .11 * (wisps - .46)) * (1. - smoothstep(.74,1.,abs(uv.x)));
            gl_FragColor = vec4(fire, params.z * alpha * (.54 + .44 * max(rim,heat)));
            return;
          }
          if (params.x > 3.5) {
            float falloff = max(0., 1. - length(uv));
            bool spark = params.x < 4.5;
            vec3 tint = spark ? vec3(1.,.67,.19) : vec3(1.,.28,.035);
            gl_FragColor = vec4(tint, params.z * (spark ? smoothstep(0.,.56,falloff) : falloff * falloff));
            return;
          }
          bool flame = params.x > .5 && params.x < 1.5;
          float seed = params.y;
          vec2 flow = vec2(seed, seed * .37 - time * (flame ? .83 : .117));
          float low = texture2D(smokeNoise, uv * .39 + flow).r;
          float high = texture2D(smokeNoise, uv * .91 + flow * 1.44 + low * .12).r;
          float detail = texture2D(smokeNoise, uv * 2.3 + flow * 1.76 + high * .2).r;
          float density = low * .59 + high * .31 + detail * .1;
          float opacity = params.z;
          vec3 rgb;
          if (flame) {
            uv.x += (density - .45) * (.55 + uv.y * .43);
            uv.x *= 1.22 + uv.y * .57;
            float heat = 1.03 - length(uv + vec2(0., .19)) + (density - .46) * 2.12 + (detail - .5) * .47;
            rgb = mix(vec3(.66,.082,.014), vec3(1.,.54,.054), smoothstep(.10,.76,heat));
            rgb = mix(rgb, vec3(1.,.99,.76), smoothstep(.54,1.07,heat));
            opacity *= smoothstep(.02,.42,heat) * (1. - smoothstep(.64,1.,length(coord)));
          } else {
            float edge = 1. - length(uv) + (density - .5) * .81 + (params.x < .5 ? (detail - .5) * .56 : 0.);
            float shade = clamp(.025 + density + (detail - .5) * .27 + uv.y * .19 - uv.x * .09, 0., 1.);
            vec3 ash = mix(vec3(.047,.048,.059), vec3(.35,.34,.33), shade);
            vec3 powder = mix(vec3(.22,.21,.20), vec3(.87,.84,.78), shade);
            vec3 steam = mix(vec3(.41,.56,.62), vec3(.98,1.,1.), shade);
            rgb = (params.x < .5 ? ash : params.x < 2.5 ? powder : steam) *
              mix(vec3(1.), vec3(.47,.57,.72), night);
            opacity *= smoothstep(.0,.78,edge) * (1. - smoothstep(.67,1.,length(uv)));
          }
          gl_FragColor = vec4(rgb, opacity);
        }`,
    })
    this.mesh = new THREE.Mesh(geometry, material)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 4
    this.mesh.name = 'powder-fire-and-spray'
  }

  get remaining() { return capacity - this.count }

  begin(time: number, night: boolean) {
    this.count = 0
    this.time.value = time
    this.night.value = Number(night)
  }

  add(kind: number, x: number, y: number, z: number, radius: number, seed: number, alpha: number, stretch = 1) {
    if (this.count >= capacity || alpha <= .012) return
    const data = this.buffer.array
    const i = this.count++ * this.buffer.stride
    data[i] = x
    data[i + 1] = y
    data[i + 2] = z
    data[i + 3] = radius
    data[i + 4] = kind
    data[i + 5] = seed
    data[i + 6] = alpha
    data[i + 7] = stretch
  }

  commit() {
    this.buffer.commit(this.mesh, this.count)
  }
}
