import * as THREE from 'three'
import windSea from '../../assets/ocean/wind-sea.png'

// Shared display-space exposure for both ocean projections.
export const moonlitWater = 'vec3(.29, .42, .56)'

// Only sea fragments sample the projected torpedoes. The same depth test
// as the waves hides them behind every hull, including ships in a turn.
export const surfaceEffects = `
  uniform sampler2D uTorpedoes;
  uniform vec2 uSurfacePixel;
  uniform float uWaveTime, uBlast, uBeamPower;
  uniform vec4 uWreck, uBeam;
  vec3 surfaceColor(vec3 water, vec2 sea, vec2 slope) {
    if (uBeamPower > 0.) {
      vec2 d = uBeam.zw - uBeam.xy;
      vec2 p = sea - uBeam.xy;
      float t = clamp(dot(p, d) / max(dot(d, d), 1.), 0., 1.);
      float gap = length(p - t * d + 9. * slope);
      float glints = smoothstep(-.1, .4, slope.x + slope.y);
      water += vec3(.86, .25, 1.) * uBeamPower * (1. - smoothstep(0., 92., gap)) * (.23 + .88 * glints);
    }
    if (uWreck.z > 0.) {
      // Project the flash and pressure front in ship lengths. Wave slopes
      // break the reflection up into ripples, even at grazing angles.
      float d = length((sea - uWreck.xy) / uWreck.z + .035 * slope);
      float glints = smoothstep(-.13, .39, slope.y + .62 * slope.x);
      float t = smoothstep(.25, 1., uWreck.w);
      float ridge = 1. - smoothstep(.009, .063, abs(d - .96 * sqrt(t)));
      water += vec3(.48, .69, .73) * ridge * glints * 3. * t * (1. - t);
      water += vec3(1., .36, .07) * uBlast * exp2(-8. * d * d) * (.21 + 1.5 * glints);
    }
    if (uSurfacePixel.x == 0.) return water;
    vec4 trail = texture2D(uTorpedoes, gl_FragCoord.xy * uSurfacePixel);
    return water * (1. - trail.a) + trail.rgb;
  }
`

export function surfaceUniforms() {
  return {
    uTorpedoes: { value: null as THREE.CanvasTexture | null },
    uSurfacePixel: { value: new THREE.Vector2() },
    uWaveTime: { value: 0 },
    uWreck: { value: new THREE.Vector4(0, 0, 0, 0) },
    uBlast: { value: 0 },
    uBeam: { value: new THREE.Vector4() },
    uBeamPower: { value: 0 },
  }
}

export type SurfaceUniforms = ReturnType<typeof surfaceUniforms>

/** RG encodes the Blender Ocean slopes, B the compression of breaking crests. */
export function battleOceanMaterial(surface: SurfaceUniforms) {
  const waves = new THREE.TextureLoader().load(windSea)
  waves.wrapS = waves.wrapT = THREE.RepeatWrapping
  return new THREE.ShaderMaterial({
    depthWrite: false,
    uniforms: {
      ...surface,
      uWaves: { value: waves },
      uWeather: { value: 0 },
      uNight: { value: false },
      uDebugMap: { value: false },
      uResolution: { value: new THREE.Vector2(1, 1) },
      uOrigin: { value: new THREE.Vector2() },
      uScale: { value: new THREE.Vector2() },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec2 vSea;
      uniform vec2 uResolution;
      uniform vec2 uOrigin;
      uniform vec2 uScale;
      void main() {
        vUv = uv;
        // Invert the tactical camera's isometric projection on the sea plane.
        vec2 p = (vec2(uv.x, 1.0 - uv.y) * uResolution - uOrigin) / uScale;
        vSea = vec2(p.x + p.y, p.y - p.x) * 0.5;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: surfaceEffects + `
      varying vec2 vUv;
      varying vec2 vSea;
      uniform sampler2D uWaves;
      uniform float uWeather;
      uniform bool uNight;
      uniform bool uDebugMap;
      void main() {
        float wind = uWaveTime;
        mat2 turn = mat2(0.8, 0.6, -0.6, 0.8);
        vec3 swell = texture2D(uWaves, vSea / 2450.0 - wind * vec2(.014,.006)).rgb;
        vec3 ripple = texture2D(uWaves, turn * vSea / 845.0 + .097 * (swell.rg - .5) - wind * vec2(.026,-.009)).rgb;
        vec2 slope = (swell.rg - .5) * 1.82 + (ripple.rg - .5) * 1.36;
        if (!uDebugMap) {
          vec2 capillary = texture2D(uWaves, vSea / 217.0 + wind * vec2(.018,-.041)).rg;
          slope += (capillary - .5) * .85;
        }
        float face = dot(slope, vec2(.72, .69));
        float reflection = smoothstep(-.17, .36, face);
        vec3 deep = mix(vec3(.043,.172,.254), vec3(.056,.141,.201), uWeather);
        vec3 sky = mix(vec3(.41,.62,.70), vec3(.33,.49,.56), uWeather);
        if (uNight) {
          deep = vec3(.017, .13, .19);
          sky = vec3(.085, .31, .40);
        }
        vec3 water = mix(deep, sky, .18 + .69 * reflection);
        // Narrow glints on the sun-facing side of individual waves.
        vec2 halfSlope = slope - vec2(.22, .115);
        float sheen = exp2(-105.0 * dot(halfSlope, halfSlope));
        water += vec3(.40,.46,.48) * sheen * (1.0 - .69 * uWeather) * (.32 + .68 * vUv.y);
        float foam = smoothstep(.13, .63, swell.b * (.52 + ripple.g * .55) + ripple.b * (.44 + face) + .044 * uWeather);
        water = mix(water, vec3(.79,.89,.89), foam * .85);
        if (uNight) water *= ${moonlitWater};
        gl_FragColor = vec4(surfaceColor(water * (1.08 - .32 * distance(vUv, vec2(.5))), vSea, slope), 1.0);
      }
    `,
  })
}
