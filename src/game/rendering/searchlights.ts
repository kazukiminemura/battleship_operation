import * as THREE from 'three'
import { shipContactDimensions } from '../simulation/ship-contact'
import { TICKS_PER_SECOND } from '../simulation/ticker'
import type { ShipEntity } from '../simulation/types'
import type { ShipVisual } from './combat-ship-visual'

// In hull lengths, the beam descends from the bridge to a broad patch of sea.
// Both ocean shaders use their own lighting, so shade the footprint explicitly.
const strip = new THREE.PlaneGeometry(1, 2, 48, 1)
const beam = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
  blending: THREE.AdditiveBlending,
  vertexShader: `
    varying vec2 v;
    void main() {
      v = vec2(uv.x, position.y);
      float width = .009 + .26 * min(uv.x, .75);
      float height = max(0., 1. - uv.x * 1.5);
      vec4 local = vec4(uv.x, position.y * width, height, 1.);
      #ifdef USE_INSTANCING
        local = instanceMatrix * local;
      #endif
      gl_Position = projectionMatrix * modelViewMatrix * local;
    }`,
  fragmentShader: `
    varying vec2 v;
    void main() {
      float edge = 1. - smoothstep(.06, 1., abs(v.y));
      float shaft = (.24 + .72 * exp(-v.x * 10.)) * (1. - smoothstep(.48, .76, v.x));
      vec2 d = (v - vec2(.68, 0.)) * vec2(3.2, 1.);
      float pool = .38 * pow(max(0., 1. - dot(d,d)), 2.);
      gl_FragColor = vec4(1., .93, .75, shaft * edge + pool);
    }`,
})
beam.forceSinglePass = true

export function createSearchlights(visual: ShipVisual, ship: ShipEntity) {
  const { length, beam: breadth } = shipContactDimensions(ship)
  const lights = new THREE.Group()
  let bridge: THREE.Object3D | undefined
  visual.model.traverseVisible(node => {
    if ((node.userData.category === 'bridge' || node.name.endsWith('-bridge')) &&
        (!bridge || node.position.x > bridge.position.x)) bridge = node
  })
  const unit = visual.model.scale.x / visual.scale
  const x = bridge ? bridge.position.x * unit : length * .06
  const y = bridge ? bridge.position.z * unit : 0
  const reach = length * 1.85
  const spots: THREE.SpotLight[] = []
  const beams = [-1, 1].map(side => {
    const light = new THREE.Mesh(strip, beam)
    light.position.set(x, y + side * breadth * .22, 0)
    light.scale.set(reach, reach, length * .115)
    // Bound the number of real lights regardless of fleet size. Only the
    // flagship's beams illuminate nearby hulls and terrain in the 3D scene.
    if (ship.id === 'ship.player') {
      const spot = new THREE.SpotLight(0xffedc5, 4, 0, .19, .75, 0)
      spot.position.z = 1
      spot.target.position.x = 2 / 3
      light.add(spot, spot.target)
      spots.push(spot)
    }
    lights.add(light)
    return { light, side }
  })
  let spill: THREE.PointLight | undefined
  if (ship.id === 'ship.player') {
    spill = new THREE.PointLight(0xffe8be, 1.7, 0, 0)
    spill.position.set(x - .065 * length, y, .145 * length)
    lights.add(spill)
  }
  visual.group.add(lights)
  return {
    lights,
    aim(scale: number, tick: number) {
      lights.scale.setScalar(scale)
      const sweep = .52 + .21 * Math.sin(tick / TICKS_PER_SECOND * .55)
      for (const { light, side } of beams) light.rotation.z = side * sweep
      for (const spot of spots) spot.distance = reach * scale
      if (spill) spill.distance = reach * .19 * scale
    },
  }
}
