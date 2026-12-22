import { yamatoBatteries } from './yamato-aa'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

type Palette = Record<'hull' | 'metal' | 'dark' | 'armor' | 'glass', THREE.Material>
type Point = [number, number, number]
type Section = 'bridge' | 'funnel'
const edge = new THREE.MeshStandardMaterial({ color: 0x939fa0, roughness: 0.68 })
const canvas = new THREE.MeshStandardMaterial({ color: 0xb3a891, roughness: 0.95 })
const templates = new WeakMap<Palette, Partial<Record<Section, THREE.Group>>>()

// Longitudinal center, bottom, length, beam and height in Blender kit units.
export const yamatoDeckhouses = {
  bridge: [
    [-0.15, 0, 1.18, 1.04, 0.175],
    [-0.19, 0.175, 1, 0.87, 0.16],
  ],
  // Narrow the lower aft trunk to leave the weather-deck AA tubs clear.
  funnel: [
    [0.211, 0, 0.916, 0.921, 0.163],
    [-0.596, 0, 0.685, 0.491, 0.291],
    [0.215, 0.163, 0.883, 0.713, 0.165],
    [-0.69, 0.291, 0.48, 0.427, 0.191],
  ],
} as const

// Local coordinates follow the Blender kit, +X forward. Batch the fixed fittings
// by finish so the railings, vents and rigging don't cost a draw call per piece.
function buildFittings(section: Section, m: Palette) {
  const batches = new Map<THREE.Material, THREE.BufferGeometry[]>()
  function place(g: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) {
    if (!batches.has(mat)) batches.set(mat, [])
    batches.get(mat)?.push(g.translate(x, y, z))
  }
  function box(x: number, y: number, z: number, l: number, h: number, w: number, mat = m.hull) {
    place(new THREE.BoxGeometry(l, h, w), mat, x, y, z)
  }
  function drum(x: number, y: number, z: number, r: number, h: number, mat: THREE.Material = edge, taper = 1) {
    place(new THREE.CylinderGeometry(r * taper, r, h, 16), mat, x, y, z)
  }
  function rod(a: Point, b: Point, r: number, mat: THREE.Material = edge) {
    const dir = new THREE.Vector3(...b).sub(new THREE.Vector3(...a))
    const g = new THREE.CylinderGeometry(r, r, dir.length(), 6)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()))
    place(g, mat, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
  }
  function house(x: number, bottom: number, l: number, w: number, h: number) {
    const y = bottom + h
    // Clipped corners on the armored deckhouses.
    const shell = new THREE.CylinderGeometry(1, 1, h, 8).rotateY(Math.PI / 8)
    const pos = shell.getAttribute('position')
    for (let i = 0; i < pos.count; i++) {
      const corner = (v: number, span: number) => Math.sign(v) * (span / 2 - (Math.abs(v) < 0.5 ? 0.09 : 0))
      pos.setXYZ(i, corner(pos.getX(i), l), pos.getY(i), corner(pos.getZ(i), w))
    }
    place(shell.clone().scale(1.02, 0.018 / h, 1.03), edge, x, y, 0)
    place(shell, m.hull, x, y - h / 2, 0)
    for (const side of [-1, 1]) {
      const z = (side * w) / 2
      for (let i = 0; i < 8; i++) {
        const dx = x + (i / 7 - 0.5) * (l - 0.24)
        box(dx, y - 0.055, z, 0.044, 0.032, 0.009, m.dark)
        rod([dx, y, z], [dx, y + 0.06, z], 0.004)
      }
      rod([x - l / 2 + 0.12, y + 0.06, z], [x + l / 2 - 0.12, y + 0.06, z], 0.004)
    }
  }
  function railing(x: number, end: number, y: number, z: number) {
    const steps = Math.ceil((end - x) / .115)
    for (let i = 0; i <= steps; i++) {
      const at = x + (end - x) * i / steps
      rod([at, y, z], [at, y + .054, z], .004)
    }
    for (const h of [.026, .054]) rod([x, y + h, z], [end, y + h, z], .003, edge)
  }
  function lookout(x: number, y: number, z: number) {
    drum(x, y - 0.047, z, 0.078, 0.095, m.metal, 1.46)
    drum(x, y + 0.027, z, 0.114, 0.06)
    drum(x, y + 0.058, z, 0.102, 0.006, m.dark)
    drum(x, y + 0.1, z, 0.035, 0.085, m.hull)
    const s = Math.sign(z)
    rod([x, y + 0.158, z - 0.056 * s], [x, y + 0.158, z + 0.046 * s], 0.061, m.hull)
    rod([x, y + 0.158, z + 0.046 * s], [x, y + 0.158, z + 0.058 * s], 0.057)
    rod([x, y + 0.158, z + 0.058 * s], [x, y + 0.158, z + 0.06 * s], 0.045, m.glass)
  }
  for (const [x, bottom, l, w, h] of yamatoDeckhouses[section]) house(x, bottom, l, w, h)
  if (section === 'bridge') {
    for (const s of [-1, 1]) {
      box(-0.45, 0.362, s * 0.407, 0.5, 0.052, 0.23)
      box(-.15, .224, s * .54, 1.06, .036, .263)
      box(-.15, .45, s * .39, .99, .036, .24)
      for (const x of [-.63, -.33, .005, .32]) {
        rod([x, .16, s * .5], [x, .213, s * .645], .014)
        rod([x, .323, s * .366], [x, .45, s * .483], .012)
      }
      railing(-.365, -.317, .466, s * .51)
      railing(-.1, .166, .466, s * .51)
      box(.055, .68, s * .384, .197, .037, .253)
      for (const x of [-.02, .13]) rod([x, .54, s * .285], [x, .68, s * .46], .012)
      box(-.466, .751, s * .315, .211, .035, .304)
      for (const x of [-.54, -.392]) {
        rod([x, .46, s * .306], [x, .75, s * .404], .013)
      }
      lookout(-.564, .506, s * .465)
      for (const x of [-0.61, -0.47, -0.33]) {
        rod([x, 0.181, s * 0.47], [x, 0.352, s * 0.52], 0.013)
      }
      // Paired ventilators below the signal deck.
      for (const x of [-0.3, 0.041, 0.296]) {
        box(x, 0.067, s * 0.526, 0.154, 0.117, 0.025, m.armor)
        for (let i = 0; i < 5; i++) box(x, 0.026 + i * 0.02, s * 0.541, 0.146, 0.007, 0.012, edge)
      }
    }
  } else {
    drum(-0.736, 0.549, 0, 0.147, 0.149, m.metal, 0.855)
    rod([-0.736, 0.607, -0.32], [-0.736, 0.607, 0.32], 0.038)
    drum(-0.736, 0.63, 0, 0.106, 0.105)
    for (const s of [-1, 1]) {
      box(-0.736, 0.612, s * 0.314, 0.098, 0.094, 0.082)
      // Continuous galleries tie the individual tubs back to the uptake.
      box(-.13, .352, s * .365, 1.515, .038, .26)
      box(.098, .352, s * .531, 1.066, .038, .235)
      box(.056, .564, s * .302, .93, .033, .226)
      for (const x of [-.37, -.155, .084, .334, .46]) {
        rod([x, .344, s * .296], [x, .56, s * .392], .015)
        rod([x, .344, s * .296], [x, .56, s * .296], .012)
      }
      for (const x of [-.84, -.567, -.344]) {
        rod([x, .19, s * .211], [x, .35, s * .413], .017)
      }
      railing(-.379, .447, .58, s * .421)
      railing(-.41, .595, .369, s * .402)
      rod([.04, .572, s * .274], [.04, .772, s * .34], .033)
      lookout(.04, .833, s * .34)
      // Canvas-covered cutters, supported on two cradles and slung from davits.
      const z = s * 0.608
      place(new THREE.SphereGeometry(1, 16, 8).scale(0.34, 0.088, 0.101), m.armor, 0.195, 0.111, z)
      place(new THREE.SphereGeometry(1, 16, 8).scale(0.326, 0.044, 0.093), canvas, 0.195, 0.158, z)
      for (const x of [-0.009, 0.399]) {
        box(x, 0.036, z, 0.038, 0.071, 0.134)
        rod([x, 0.051, s * 0.479], [x, 0.256, s * 0.482], 0.014)
        rod([x, 0.256, s * 0.482], [x, 0.34, z], 0.012)
        rod([x, 0.34, z], [x, 0.17, z], 0.004, m.dark)
      }
      // Tripod stays and halyards at the aft end of the uptake.
      rod([-0.45, 0.254, s * 0.22], [-0.629, 1.174, 0], 0.015)
      rod([-0.63, 1.472, 0], [-0.63, 1.274, s * 0.543], 0.003, m.dark)
      rod([-0.63, 1.274, s * 0.543], [-0.542, 0.36, s * 0.208], 0.003, m.dark)
      rod([-0.63, 1.016, 0], [-0.63, 1.274, s * 0.314], 0.008)
    }
    rod([-0.63, 0.435, 0], [-0.63, 1.519, 0], 0.02, m.metal)
    rod([-0.63, 1.274, -0.55], [-0.63, 1.274, 0.55], 0.012, m.metal)
    drum(-0.63, 1.125, 0, 0.09, 0.054)
  }
  const root = new THREE.Group()
  root.add(yamatoBatteries[section].root.clone())
  root.name = `yamato-${section}-fittings`
  for (const [mat, geometry] of batches) {
    const mesh = new THREE.Mesh(mergeGeometries(geometry), mat)
    mesh.castShadow = mesh.receiveShadow = true
    root.add(mesh)
  }
  return root
}

export function yamatoFittings(section: Section, materials: Palette, scale: number) {
  const kit = templates.get(materials) ?? {}
  templates.set(materials, kit)
  kit[section] ??= buildFittings(section, materials)
  const instance = kit[section].clone()
  instance.scale.setScalar(scale)
  return instance
}
