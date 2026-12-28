import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { MODEL_UNITS_PER_METRE as metre } from '../data/ship-dimensions'

const paint = new THREE.MeshStandardMaterial({ color: 0x73818a, metalness: .2, roughness: .71, vertexColors: true })
const barbettes = new Map<string, THREE.BufferGeometry>()

// Keep the fixed support separate from the gun's yaw pivot. Its envelope is
// measured as an obstacle by the designer and again when the ship launches.
export function gunPedestal(radius: number, height: number) {
  const key = radius + '/' + height
  let geometry = barbettes.get(key)
  if (!geometry) {
    geometry = buildDrum(radius, height)
    barbettes.set(key, geometry)
  }
  const mesh = new THREE.Mesh(geometry, paint)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

function buildDrum(radius: number, height: number) {
  const panels = radius < 1.6 * metre ? 4 : radius < 4 * metre ? 6 : 8
  const top = height / 2
  const lip = Math.min(height * .075, radius * .06, .18 * metre)
  const wall = radius - Math.min(.14 * radius, .32 * metre)
  const low = -top + lip * 2, high = top - lip * 3
  // Radius, height and light falloff under the gun race and at the deck joint.
  const profile = [
    [radius, -top, .3], [radius, -top + lip, .65], [wall, low, 1.18],
    [wall, low + lip, .88], [wall, high - lip, .83], [wall, high, .43],
    [radius, high + lip, 1.12], [radius, top - lip, 1.28],
    [wall * .94, top - lip, .24], [wall * .94, top, .24], [0, top, .24],
  ] as const
  const drum = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), panels * 4)
  const parts: THREE.BufferGeometry[] = []
  // Vertex tints keep the bearing, joints and climbing irons in one draw.
  function add(part: THREE.BufferGeometry, shade?: number) {
    const colors = new Float32Array(part.getAttribute('position').count * 3)
    for (let i = 0; i < colors.length; i += 3) {
      colors.fill(shade ?? profile[i / 3 % profile.length]![2], i, i + 3)
    }
    part.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    parts.push(part.deleteAttribute('uv'))
  }
  add(drum)

  const gauge = Math.min(.075 * metre, .06 * radius)
  const rise = Math.min((high - low) * .33, 1.1 * metre)
  const depth = radius - wall
  for (let i = 0; i < panels; i++) {
    const angle = (i + .5) * 2 * Math.PI / panels
    add(new THREE.BoxGeometry(gauge, high - low, gauge)
      .translate(0, (low + high) / 2, wall).rotateY(angle), .38)
    // Taper each joint stiffener from the foot ring back into the plating.
    const knee = new THREE.BoxGeometry(gauge * 1.8, rise, depth)
    const pos = knee.getAttribute('position')
    for (let v = 0; v < pos.count; v++) {
      if (pos.getY(v) > 0 && pos.getZ(v) > 0) pos.setZ(v, -depth * .25)
    }
    knee.computeVertexNormals()
    add(knee.translate(0, low + (rise - lip) / 2, wall + depth * .44).rotateY(angle), 1.12)
  }

  // The service ladder sits between two joints on the starboard side.
  const width = Math.min(.53 * metre, radius * .46)
  const steps = Math.floor((high - low) / (.34 * metre))
  if (steps >= 2 && width >= .34 * metre) {
    for (const side of [-1, 1]) {
      add(new THREE.BoxGeometry(gauge, high - low, depth * .95)
        .translate(side * width / 2, (low + high) / 2, wall + depth * .24), .55)
    }
    for (let i = 0; i < steps; i++) {
      const y = low + (i + .5) * (high - low) / steps
      add(new THREE.BoxGeometry(width, gauge * .78, gauge).translate(0, y, wall + depth * .58), 1.6)
    }
  }
  return mergeGeometries(parts)
}
