import * as THREE from 'three'
import { moonlitWater, surfaceEffects, type SurfaceUniforms } from './battle-ocean'
import windSea from '../../assets/ocean/wind-sea.png'
import { shipContactDimensions } from '../simulation/ship-contact'
import type { ShipEntity } from '../simulation/types'

// Like battle-ocean, shade in display space. Match the chase camera's fog
// on both sides of the horizon, even when looking away from the light.
const atmosphere = `
  uniform sampler2D waves;
  uniform float time, storm;
  uniform bool night;
  uniform vec3 sun, haze;
  uniform vec2 fogRange;
  vec3 skyColor(vec3 ray) {
    float elevation = max(ray.z, 0.);
    if (night) {
      vec3 sky = mix(haze, vec3(.012, .032, .09), 1. - exp2(-14. * elevation));
      float halo = exp2(125. * (dot(ray, sun) - 1.));
      return sky + vec3(.18, .23, .29) * halo * (1. - storm);
    }
    vec3 high = mix(vec3(.19, .46, .69), vec3(.18, .25, .32), storm);
    vec3 sky = mix(haze, high, 1. - exp2(-7. * elevation));
    float glare = exp2(11. * (dot(ray, sun) - 1.)) * (1. - storm);
    return sky + vec3(.70, .56, .42) * glare * (1. - exp2(-10. * elevation));
  }
`

export class ChaseOcean {
  readonly group = new THREE.Group()
  private readonly time = { value: 0 }
  private readonly storm = { value: 0 }
  private readonly night = { value: false }
  private readonly haze = new THREE.Color()
  private readonly fogRange = new THREE.Vector2()
  private readonly pose = new THREE.Vector4()
  private readonly hull = new THREE.Vector4()
  readonly flash = new THREE.Vector4(0, 0, 0, 0)
  readonly flashTint = new THREE.Color()

  constructor(lightDirection: THREE.Vector3, surface: SurfaceUniforms) {
    const waves = new THREE.TextureLoader().load(windSea)
    waves.wrapS = waves.wrapT = THREE.RepeatWrapping
    waves.anisotropy = 4
    const uniforms = {
      waves: { value: waves }, time: this.time, storm: this.storm, night: this.night,
      sun: { value: lightDirection }, haze: { value: this.haze }, fogRange: { value: this.fogRange },
    }
    const plane = new THREE.PlaneGeometry(2, 2)
    const sky = new THREE.Mesh(plane, new THREE.ShaderMaterial({
      uniforms, depthWrite: false, toneMapped: false,
      vertexShader: `
        varying vec3 direction;
        void main() {
          vec2 size = vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
          vec2 p = (position.xy + projectionMatrix[2].xy) / size;
          direction = vec3(p, -1.) * mat3(viewMatrix);
          gl_Position = vec4(position.xy, 1., 1.);
        }`,
      fragmentShader: atmosphere + `
        varying vec3 direction;
        void main() {
          vec3 ray = normalize(direction);
          // Distant, wind-stretched cloud banks fade into the horizon.
          vec2 p = ray.xy / max(.04, ray.z) * vec2(.065, .11) - time * vec2(.002, .001);
          float bank = texture2D(waves, p, 3.).r + .62 * texture2D(waves, vec2(p.y, -p.x) * 1.63, 3.).g - .81;
          vec3 clouds = night ? vec3(.12, .17, .25) : mix(vec3(.95, .96, .95), vec3(.14, .21, .27), storm);
          float cover = smoothstep(-.015, .055, bank) * smoothstep(.01, .12, ray.z);
          vec3 sky = skyColor(ray);
          if (night && storm == 0.) {
            // Anchor the moon and stars to the sky as the ship turns.
            vec2 cell = ray.xy / (1. + max(ray.z, 0.)) * 82.;
            float star = fract(sin(dot(floor(cell), vec2(41.7, 97.3))) * 4257.);
            float point = 1. - smoothstep(.02, .12, length(fract(cell) - .5));
            sky += smoothstep(.932, .998, star) * point * smoothstep(.025, .16, ray.z) * .68;
            sky += vec3(.80, .82, .78) * (1. - smoothstep(.012, .014, distance(ray, sun)));
          }
          gl_FragColor = vec4(mix(sky, clouds, (.27 + .19 * storm) * cover), 1.);
        }`,
    }))
    sky.frustumCulled = false
    // Depth-test the far-plane sky after opaque objects to skip hidden pixels.
    sky.renderOrder = 1
    const sea = new THREE.Mesh(plane, new THREE.ShaderMaterial({
      uniforms: { ...uniforms, ...surface, pose: { value: this.pose }, hull: { value: this.hull },
        flash: { value: this.flash }, flashTint: { value: this.flashTint } },
      depthWrite: true, toneMapped: false,
      vertexShader: `
        uniform vec4 pose, hull;
        varying vec2 seaPoint, local;
        void main() {
          seaPoint = (modelMatrix * vec4(position, 1.)).xy;
          vec2 delta = seaPoint - pose.xy;
          local = vec2(dot(delta, pose.zw), dot(delta, vec2(pose.w, -pose.z))) * hull.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: atmosphere + surfaceEffects + `
        uniform vec4 hull, flash;
        uniform vec3 flashTint;
        varying vec2 seaPoint, local;
        // Local X is in ship lengths, Y in beams. Only the active end
        // changes in reverse: the physical waterline stays under the hull.
        vec3 hullWash(vec3 water, vec2 ripple) {
          float side = abs(local.y);
          float ratio = hull.y / hull.x;
          float bow = clamp((.49 - local.x) / .35, 0., 1.);
          float stern = clamp((-.27 - local.x) / .23, 0., 1.);
          float edge = .475 * bow * (2. - bow) * sqrt(1. - stern * stern);
          float gap = max(0., side - edge) + max(0., abs(local.x) - .5) * ratio;
          water *= .48 + .52 * smoothstep(.0, .27, gap);
          if (hull.z == 0.) return water;

          float run = .5 - local.x * hull.w;
          float aft = (run - 1.) * ratio;
          // Break the crests with the existing wave field and advect a
          // finer layer from the leading edge toward the trailing end.
          vec2 flow = vec2(run * ratio * .48 - time * .59, local.y * .97);
          vec2 churn = textureLod(waves, flow, 1.).rg - .5;
          float spray = dot(churn, vec2(2.8, 1.5)) + dot(ripple, vec2(1.6, 1.1));
          float swell = dot(ripple, vec2(2., -2.7));
          float outer = side - edge + spray * .15 + swell * .12;
          float seam = (1. - smoothstep(.01, .15, abs(outer - .032))) * (1. - smoothstep(.92, 1.02, run));
          float front = side - (.09 + .27 * run * ratio + .18 * run * run) + spray * .26 + swell * .32;
          float ridge = 1. - smoothstep(.015, .13 + .23 * max(0., run), abs(front));
          ridge = max(ridge, .50 * (1. - smoothstep(.02, .25, abs(front + .32 + .28 * run))));
          ridge *= (1. - smoothstep(.14, 1.08, run)) * clamp(.65 + 2.1 * swell, .05, 1.1);
          float wash = 1. - smoothstep(.025, .19 + .21 * max(0., aft), abs(side - .17 + spray * .12));
          wash *= smoothstep(-.64, -.13, aft) * (1. - smoothstep(.02, 2.1, aft));
          float foam = max(.58 * seam, max(ridge, wash)) * smoothstep(-.02, .025, run);
          foam *= hull.z * clamp(.78 + spray * 1.36, .06, 1.4);
          return mix(water, vec3(.84, .96, .98), min(foam, .96));
        }
        void main() {
          vec3 eye = normalize(cameraPosition - vec3(seaPoint, 0.));
          float wind = uWaveTime;
          mat2 turn = mat2(.8, .6, -.6, .8);
          // World-locked swells bend the shorter cross sea. Rotate its
          // encoded slope back into the same axes before composing normals.
          vec3 swell = texture2D(waves, seaPoint / 1510. - wind * vec2(.011, .005)).rgb;
          vec3 chop = texture2D(waves, turn * seaPoint / 476. + (swell.rg - .5) * .081
            - wind * vec2(.019, .009)).rgb;
          vec2 fine = texture2D(waves, seaPoint / 142. - wind * vec2(.031, -.014)).rg;
          vec2 slope = (swell.rg - .5) * 1.42 + (chop.rg - .5) * turn * 1.08 + (fine - .5) * .79;
          vec3 normal = normalize(vec3(slope * (1. + .48 * storm), 1.));
          vec3 reflected = reflect(-eye, normal);
          // Blend toward the mean reflection as waves project below a pixel.
          float weight = smoothstep(0., .29, eye.z);
          float grazing = 1. - clamp(mix(.19, dot(eye, normal), weight), 0., 1.);
          float fresnel = .055 + .79 * grazing * grazing * grazing * grazing;
          vec3 deep = mix(vec3(.025, .185, .263), vec3(.033, .116, .168), storm);
          float face = smoothstep(-.32, .45, dot(normal.xy, sun.xy));
          vec3 water = deep + vec3(.032, .147, .143) * face * (1. - .45 * storm);
          water = mix(water, skyColor(reflected), fresnel);
          float glint = exp2(224. * (dot(reflected, sun) - 1.));
          water += vec3(.62, .56, .46) * glint * (1. - .93 * storm);
          float foam = smoothstep(.16 - .09 * storm, .55, swell.b * (.6 + chop.g) + chop.b * .53);
          water = mix(water, vec3(.8, .89, .89), foam * .78);
          if (hull.x > 0. && abs(local.x) < 1. && abs(local.y) < 4.) {
            water = hullWash(water, fine + chop.rg - 1.);
          }
          if (night) {
            water *= ${moonlitWater};
            water += vec3(.39, .50, .60) * glint * (1. - storm);
          }
          if (flash.w > 0.) {
            vec3 toFlash = flash.xyz - vec3(seaPoint, 0.);
            float falloff = 1. - smoothstep(0., 310., length(toFlash));
            vec3 light = normalize(toFlash);
            float reflection = exp2(22. * (dot(reflected, light) - 1.));
            water += flashTint * flash.w * falloff *
              (1.8 * reflection + .35 * max(dot(normal, light), 0.));
          }
          float mist = smoothstep(fogRange.x, fogRange.y, 1. / gl_FragCoord.w);
          gl_FragColor = vec4(mix(surfaceColor(water, seaPoint * vec2(1., -1.), slope), haze, mist), 1.);
        }`,
    }))
    this.group.add(sea, sky)
  }

  setAtmosphere(fog: THREE.Fog, storm: number, night: boolean) {
    this.haze.copyLinearToSRGB(fog.color)
    this.fogRange.set(fog.near, fog.far)
    this.storm.value = storm
    this.night.value = night
  }

  update(camera: THREE.PerspectiveCamera, timeSeconds: number, player?: ShipEntity): void {
    this.group.position.set(camera.position.x, camera.position.y, 0)
    this.group.scale.setScalar(camera.far * Math.max(2, camera.aspect))
    this.time.value = timeSeconds
    if (!player || player.destroyed) {
      this.hull.set(0, 0, 0, 0)
      return
    }
    const { length, beam } = shipContactDimensions(player)
    const speed = Math.abs(player.speed)
    const power = speed > .03 && player.maxSpeed > 0 ? Math.min(1, speed / player.maxSpeed) ** .55 : 0
    this.pose.set(player.pos.x, -player.pos.y, Math.cos(player.angle), -Math.sin(player.angle))
    this.hull.set(1 / length, 1 / beam, power, Math.sign(player.speed))
  }
}
