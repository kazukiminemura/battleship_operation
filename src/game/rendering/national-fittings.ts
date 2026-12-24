import * as THREE from 'three'
import type { HullCatalogEntry } from '../data/hull-catalog'
import { bowSheer } from './naval-geometry'
import { hullShell, MATERIALS, type shipFrame } from './weapon-model'

type Frame = ReturnType<typeof shipFrame>
const liveries: Record<string, { paint: number; bands: number }> = {
  '日本型': { paint: 0xa8b8c1, bands: 1 },
  '米国型': { paint: 0x779ac1, bands: 2 },
  '英国型': { paint: 0x96b9ac, bands: 3 },
  'ドイツ型': { paint: 0x858895, bands: 4 },
}
const paintCache = new WeakMap<THREE.MeshStandardMaterial, Map<number, THREE.MeshStandardMaterial>>()

// Blender templates share their materials with the entire fleet. Never recolour them in place.
function tinted(source: THREE.MeshStandardMaterial, colour: number) {
  let variants = paintCache.get(source)
  if (!variants) {
    variants = new Map()
    paintCache.set(source, variants)
  }
  const cached = variants.get(colour)
  if (cached) return cached
  const paint = source.clone()
  paint.color.setHex(colour)
  variants.set(colour, paint)
  return paint
}

const box = new THREE.BoxGeometry()
const oval = new THREE.SphereGeometry(.5, 24, 12)
const cone = new THREE.ConeGeometry(.5, 1, 14).rotateZ(-Math.PI / 2)
const white = new THREE.MeshStandardMaterial({ color: 0xf0eace })
const amber = new THREE.MeshStandardMaterial({ color: 0xf4b52d })
const orange = new THREE.MeshStandardMaterial({ color: 0xe96d18 })

export function hasFlightDeck(hull: HullCatalogEntry) {
  const family = hull.national?.family
  return family === '空母' || family === '航空戦艦' || family === '潜水空母'
}

/** All additional fittings stay inside the shell group. They never introduce
 * extra weapon pivots or change the traverse clearance of a saved design. */
export function finishedHull(hull: HullCatalogEntry, frame: Frame) {
  const shell = hullShell(frame)
  const info = hull.national
  if (!info) return shell
  const { paint, bands } = liveries[info.country]!
  const sub = info.family === '潜水艦' || info.family === '潜水空母'
  const twin = hull.name.includes('双胴')
  const duck = hull.name.includes('アヒル')
  for (const mesh of shell.children) {
    if (mesh instanceof THREE.Mesh && mesh.name === 'blender-surface-hull-paint') {
      mesh.material = tinted(mesh.material, duck ? 0xffcc41 : paint)
    }
  }

  const { l, w, h } = frame
  const deck = h * .44
  const fittings = new THREE.Group()
  fittings.name = 'national-fittings'
  fittings.scale.set(1 / shell.scale.x, 1 / shell.scale.y, 1 / shell.scale.z)
  // Local proportions: longitudinal fraction of length, height in freeboards, lateral fraction of beam.
  function add(name: string, x: number, y: number, z: number, length: number, height: number, width: number,
    material: THREE.Material, geometry: THREE.BufferGeometry = box) {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = name
    mesh.position.set(x * l, y * deck, z * w)
    mesh.scale.set(length * l, height * deck, width * w)
    mesh.castShadow = mesh.receiveShadow = true
    fittings.add(mesh)
    return mesh
  }
  const rise = (x: number) => bowSheer(.5 + x, h) / deck
  // Follow the forecastle so the forward battery still meets the deck.
  const sections = [-.47, .1, .17, .31, .38, .45]
  function strip(name: string, start: number, end: number, y: number, z: number,
    height: number, width: number, material: THREE.Material) {
    let x = start
    for (const next of sections) {
      if (next <= x) continue
      const to = Math.min(end, next)
      const dy = (rise(to) - rise(x)) * deck / l
      const panel = add(name, (x + to) / 2, y + (rise(to) + rise(x)) / 2, z,
        Math.hypot(to - x, dy) + .0001, height, width, material)
      panel.rotation.z = Math.atan2(dy, to - x)
      if (to === end) break
      x = to
    }
  }

  if (twin) {
    // Split the kit into two narrow hulls, preserving the original outer beam.
    const surfaces = shell.children.slice()
    shell.clear()
    for (const side of [-1, 1]) {
      const pontoon = new THREE.Group()
      pontoon.name = 'pontoon'
      pontoon.scale.z = .41
      pontoon.position.z = side * w * .295 / shell.scale.z
      for (const surface of surfaces) pontoon.add(surface.clone())
      shell.add(pontoon)
    }
    strip('cross-deck', -.43, .43, .83, 0, .34, .64, MATERIALS.metal)
    for (const x of [-.36, 0, .36]) add('cross-beam', x, .64 + rise(x), 0, .028, .15, .64, MATERIALS.armor)
  }
  if (sub) {
    shell.clear()
    add('pressure-hull', 0, -.04, 0, 1, 2.02, 1, MATERIALS.armor, oval)
    strip('casing', -.425, .425, .68, 0, .64, .62, tinted(MATERIALS.metal, paint))
    add('diving-planes', -.408, .16, 0, .056, .09, 1, MATERIALS.metal)
    add('rudder', -.437, .01, 0, .056, 1.55, .07, MATERIALS.armor)
    add('sail', .018, 1.56, .27, .112, 1.56, .2, MATERIALS.armor, oval)
    for (const x of [.007, .026]) add('periscope', x, 2.61, .27, .004, 1.06, .042, MATERIALS.metal)
    add('scope-head', .032, 3.12, .27, .015, .12, .047, MATERIALS.dark)
  }
  const flight = hasFlightDeck(hull)
  if (flight) {
    const end = info.family === '空母' ? .45 : -.1
    const length = end + .47
    strip('flight-deck', -.47, end, .93, 0, .17, 1, MATERIALS.armor)
    for (const side of [-1, 1]) {
      strip('deck-edge', -.465, end - .005, 1.024, side * .455, .012, .018, white)
    }
    for (let x = -.44; x < end - .02; x += .055) {
      strip('landing-guide', x, x + .03, 1.024, -.25, .013, .027, amber)
    }
    add('island', end - length * .38, 1.44, .41, .076, .88, .145, MATERIALS.metal)
    add('control-room', end - length * .38, 1.96, .41, .086, .17, .166, MATERIALS.glass)
    add('island-roof', end - length * .38, 2.09, .41, .09, .09, .17, white)
  }
  if (hull.name.includes('ドリル')) {
    add('drill', .478, .83, 0, .082, 1.08, .27, MATERIALS.metal, cone)
    for (let i = 0; i < 4; i++) add('drill-ridge', .45 + i * .016, .83, 0, .019, 1.15 - .24 * i,
      .29 - .06 * i, white, cone)
  } else if (duck) {
    add('duck-head', .444, 2.02, 0, .104, 2.9, .96, amber, oval)
    add('bill', .49, 1.86, 0, .061, .51, .59, orange, oval)
    for (const side of [-1, 1]) add('eye', .464, 2.55, side * .405, .014, .41, .13, MATERIALS.dark, oval)
  }
  for (let i = 0; i < bands; i++) {
    add('recognition-band', -.413 + i * .009, flight ? 1.026 : 1.012, 0, .005, .017, .49, white)
  }
  shell.add(fittings)
  return shell
}
