import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { BLENDER_REFERENCE_LENGTH } from './blender-battleship'

type Point = [number, number, number]
const paint = 0x839093
const steel = 0x56646a
const dark = 0x273137
const sage = 0x556d61
const glass = 0x29454d

export const aircraftStations = [
  { x: -5.431, z: -.368 },
  { x: -5.201, z: .368 },
] as const

// The aft timber surface in battleship-kit is flat at y=0.3641.
// All local dimensions below are in the same units as the Blender hull.
function buildStern() {
  const batches = new Map<number, THREE.BufferGeometry[]>()
  const add = (color: number, geo: THREE.BufferGeometry, x: number, y: number, z: number) => {
    if (!batches.has(color)) batches.set(color, [])
    batches.get(color)?.push(geo.translate(x, y, z))
  }
  const box = (color: number, x: number, y: number, z: number, l: number, h: number, w: number) =>
    add(color, new THREE.BoxGeometry(l, h, w), x, y, z)
  const oval = (color: number, x: number, y: number, z: number, a: number, b: number, c: number) =>
    add(color, new THREE.SphereGeometry(1, 12, 8).scale(a, b, c), x, y, z)
  const rod = (color: number, a: Point, b: Point, r: number) => {
    const delta = new THREE.Vector3(...b).sub(new THREE.Vector3(...a))
    const pipe = new THREE.CylinderGeometry(r, r, delta.length(), 8)
    pipe.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize()))
    add(color, pipe, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
  }

  // Twin-float reconnaissance aircraft, noses pointing aft. Fixed deck cargo.
  function floatplane(x: number, z: number) {
    const y = 0.267
    oval(sage, x, y, z, 0.264, 0.039, 0.039)
    oval(glass, x - 0.023, y + 0.033, z, 0.088, 0.024, 0.023)
    for (const dx of [-0.07, -0.024, 0.021]) box(paint, x + dx, y + 0.047, z, 0.005, 0.018, 0.039)
    oval(sage, x - 0.041, y - 0.009, z, 0.067, 0.013, 0.31)
    oval(sage, x + 0.201, y + 0.006, z, 0.038, 0.009, 0.113)
    oval(sage, x + 0.209, y + 0.032, z, 0.046, 0.056, 0.009)
    rod(dark, [x - 0.262, y, z], [x - 0.183, y, z], 0.044)
    rod(steel, [x - 0.273, y - 0.068, z - 0.041], [x - 0.273, y + 0.068, z + 0.041], 0.005)
    oval(paint, x - 0.272, y, z, 0.02, 0.014, 0.014)
    for (const s of [-1, 1]) {
      const f = z + s * 0.093
      oval(paint, x - 0.016, 0.162, f, 0.17, 0.022, 0.021)
      for (const dx of [-0.086, 0.048]) rod(steel, [x + dx, 0.172, f], [x + dx, 0.25, z + s * 0.059], 0.006)
      rod(steel, [x - 0.06, 0.127, z], [x - 0.06, 0.148, f], 0.009)
      rod(steel, [x + 0.042, 0.127, z], [x + 0.042, 0.148, f], 0.009)
    }
  }

  // Open lattice launch rails and turntables. Retain the wood between the tracks.
  for (const { x: planeX, z } of aircraftStations) {
    const side = Math.sign(z)
    rod(steel, [-5.285, 0, z], [-5.285, 0.069, z], 0.102)
    rod(paint, [-5.285, 0.063, z], [-5.285, 0.077, z], 0.116)
    box(steel, -5.402, 0.082, z, 1.08, 0.023, 0.1)
    for (const edge of [-1, 1]) {
      const rail = z + edge * 0.046
      box(paint, -5.402, 0.127, rail, 1.08, 0.012, 0.012)
      for (let i = 0; i < 12; i++) {
        const x = -5.942 + i * 0.09
        rod(steel, [x, i % 2 ? 0.124 : 0.09, rail], [x + 0.09, i % 2 ? 0.09 : 0.124, rail], 0.005)
      }
    }
    floatplane(planeX, z)
    for (const offset of [0.144, 0.218]) box(steel, -5.478, 0.009, side * offset, 1.196, 0.014, 0.014)
    for (let i = 0; i < 8; i++) box(paint, -5.84 + i * 0.126, 0.009, side * 0.181, 0.017, 0.011, 0.102)
  }
  // Access hatch and rotating recovery derrick with a suspension cable and hook.
  box(steel, -5.253, 0.015, 0, 0.711, 0.03, 0.246)
  for (let i = 0; i < 8; i++) box(paint, -5.558 + i * 0.087, 0.035, 0, 0.081, 0.018, 0.228)
  const x = -6.054
  rod(steel, [x, 0, 0], [x, 0.115, 0], 0.105)
  rod(paint, [x, 0.113, 0], [x, 0.145, 0], 0.121)
  box(steel, x - 0.062, 0.202, 0, 0.127, 0.119, 0.166)
  box(glass, x - 0.062, 0.234, 0, 0.13, 0.032, 0.17)
  for (const side of [-1, 1]) {
    const z = side * 0.041
    rod(steel, [x - 0.089, 0.241, z], [x, 0.557, z], 0.012)
    rod(paint, [x + 0.091, 0.146, z], [x, 0.557, z], 0.012)
    rod(dark, [x, 0.557, z], [x + 0.782, 0.463, z], 0.004)
    for (const y of [0.145, 0.215]) rod(paint, [x, y, z], [x + 0.782, y + 0.25, z], 0.009)
    for (let i = 0; i < 12; i++) {
      const anchor = (n: number): Point => [x + (n * 0.782) / 12, (n % 2 ? 0.215 : 0.145) + (n * 0.25) / 12, z]
      rod(steel, anchor(i), anchor(i + 1), 0.006)
      if (i % 2 === 0) rod(steel, anchor(i), [anchor(i)[0], anchor(i)[1], 0], 0.006)
    }
  }
  rod(steel, [x, 0.557, -0.055], [x, 0.557, 0.055], 0.016)
  rod(steel, [x + 0.782, 0.463, -0.055], [x + 0.782, 0.463, 0.055], 0.017)
  rod(dark, [x + 0.782, 0.463, 0], [x + 0.782, 0.167, 0], 0.004)
  oval(steel, x + 0.782, 0.164, 0, 0.018, 0.023, 0.015)

  const root = new THREE.Group()
  root.name = 'yamato-stern'
  for (const [color, parts] of batches) {
    const mesh = new THREE.Mesh(
      mergeGeometries(parts),
      new THREE.MeshStandardMaterial({ color, metalness: 0.28, roughness: 0.62 }),
    )
    mesh.castShadow = mesh.receiveShadow = true
    root.add(mesh)
  }
  return root
}

let template: THREE.Group | undefined

export function yamatoStern(length: number): THREE.Group {
  template ??= buildStern()
  const result = template.clone()
  const scale = length / BLENDER_REFERENCE_LENGTH
  result.scale.setScalar(scale)
  result.position.y = 0.3641 * scale
  return result
}
