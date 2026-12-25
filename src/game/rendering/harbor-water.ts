import * as THREE from 'three'
import { seaNormals } from './naval-finish'

// UVs use the whole harbor viewport. The horizon and sun follow the background crop.
export function harborWater(reflection: THREE.Texture) {
  const normals = seaNormals()
  const uniforms = {
    reflection: { value: reflection },
    normals: { value: normals },
    time: { value: 0 },
    phase: { value: 0 },
    harbor: { value: new THREE.Vector4() },
  }
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthTest: false, depthWrite: false,
    vertexShader: `
      varying vec2 screen;
      void main() {
        screen = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
    fragmentShader: `
      varying vec2 screen;
      uniform sampler2D normals, reflection;
      uniform vec4 harbor;
      uniform float time, phase;
      void main() {
        vec2 p = vec2(screen.x, 1. - screen.y) * harbor.xy + harbor.zw;
        float depth = p.y - .514;
        if (depth <= 0.) discard;
        float water = smoothstep(.005, .06, depth) * smoothstep(.20, .25, p.x)
                    * (1. - smoothstep(.32, .49, depth));
        // Project two crossing trains of capillary waves onto the water.
        float distanceScale = 1. / (.24 + depth);
        vec2 sea = vec2((p.x - .5) * 1.6, 1.2) * distanceScale;
        vec2 n = texture2D(normals, sea + time * vec2(.022, -.036)).rg
               + texture2D(normals, sea * 1.63 + time * vec2(-.034, -.016)).rg - 1.;
        float swell = sin(phase - (p.x - .65) * 5. + depth * 11.);
        float slope = n.y * 5. + swell * .16;
        float sun = exp(-abs(p.x - .865 + n.x * .22) * 18.);
        float glint = smoothstep(.18, 1.1, slope);
        vec3 light = mix(vec3(.48,.64,.76), vec3(1.,.81,.47), sun);
        vec3 color = mix(vec3(.018,.065,.11), light, glint);
        float alpha = (.085 + .14 * abs(slope) + sun * glint * .46) * water;
        vec2 ripple = vec2(n.x * .09, n.y * .04) * (.3 + depth * 4.);
        float shadow = texture2D(reflection, screen + ripple).a
                     * .66 * (1. - smoothstep(.04, .36, depth));
        gl_FragColor = vec4(mix(color, vec3(.016,.044,.069), shadow),
                            alpha + shadow * (1. - alpha));
      }`,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
  mesh.frustumCulled = false
  const scene = new THREE.Scene()
  scene.add(mesh)
  return {
    scene, uniforms,
    dispose() {
      mesh.geometry.dispose()
      material.dispose()
      normals.dispose()
    },
  }
}
