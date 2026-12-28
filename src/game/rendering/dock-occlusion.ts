import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'

// Dock only. Opposite depth samples cancel on a sloping deck. Inside corners
// lose ambient light, without painting shadows into the finish of a moving gun.
export class DockOcclusion {
  private readonly target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, samples: 2, depthTexture: new THREE.DepthTexture(1, 1),
  })
  private readonly resolution = new THREE.Vector2()
  private readonly clip = new THREE.Vector3()
  private readonly material = new THREE.ShaderMaterial({
    uniforms: {
      sceneColor: { value: this.target.texture }, depthMap: { value: this.target.depthTexture },
      viewport: { value: this.resolution }, clip: { value: this.clip },
    },
    depthTest: false, depthWrite: false,
    vertexShader: `
      varying vec2 tex;
      void main() { tex = uv; gl_Position = vec4(position.xy, 0., 1.); }
    `,
    fragmentShader: `
      uniform sampler2D sceneColor, depthMap;
      uniform vec2 viewport;
      uniform vec3 clip;
      varying vec2 tex;
      float depth(vec2 uv) {
        float d = texture2D(depthMap, uv).r;
        return clip.x * clip.y / (clip.y + (clip.x - clip.y) * d);
      }
      float horizon(vec2 delta, float z, float span) {
        float dz = z - depth(tex + delta);
        return dz * inversesqrt(dz*dz + span*span) * (1. - smoothstep(.08, .36, abs(dz)));
      }
      void main() {
        float z = depth(tex);
        vec3 color = texture2D(sceneColor, tex).rgb;
        if (z < 48.) {
          float pixel = z * clip.z / viewport.y;
          float shade = 0.;
          vec2 dir = vec2(1.,0.);
          for (int i = 0; i < 8; i++) {
            float radius = clamp((.025 + .097 * mod(float(i), 2.)) / pixel, 1.5, 22.);
            vec2 v = dir * radius / viewport;
            float s = radius * pixel;
            shade += max(0., horizon(v, z, s) + horizon(-v, z, s) - .08);
            dir = mat2(.9238795, .3826834, -.3826834, .9238795) * dir;
          }
          color *= 1. - min(.46, shade * .092);
        }
        gl_FragColor = vec4(color, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  private readonly quad = new FullScreenQuad(this.material)

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    renderer.getDrawingBufferSize(this.resolution)
    this.target.setSize(this.resolution.x, this.resolution.y)
    this.clip.set(camera.near, camera.far, 2 / camera.projectionMatrix.elements[5])
    renderer.setRenderTarget(this.target)
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)
    this.quad.render(renderer)
  }

  dispose() {
    this.quad.dispose()
    this.material.dispose()
    this.target.dispose()
  }
}
