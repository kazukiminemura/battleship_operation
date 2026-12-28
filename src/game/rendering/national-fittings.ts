import * as THREE from 'three'
import type { HullCatalogEntry } from '../data/hull-catalog'
import { bowDrill } from '../data/bow-drill'
import { bowSheer, indexedSurface } from './naval-geometry'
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
const cone = new THREE.ConeGeometry(.38, 1, 32).rotateZ(-Math.PI / 2)
const collar = new THREE.CylinderGeometry(.5, .5, 1, 32).rotateZ(-Math.PI / 2)
const cuttingEdge = new THREE.MeshStandardMaterial({ color: 0xd2dce3, metalness: .48, roughness: .32, side: THREE.DoubleSide })

// A continuous raised cutting flight, tapered with the core along the local +X axis.
function drillFlight() {
  const vertices: number[] = []
  const indices: number[] = []
  const steps = 160
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const angle = t * 10 * Math.PI
    for (const [offset, radius] of [[-.048, .355], [0, .5], [.048, .355]] as const) {
      const x = .05 + t * .94 + offset * (1 - t)
      const r = radius * (1 - x)
      vertices.push(x - .5, Math.cos(angle) * r, Math.sin(angle) * r)
    }
    if (i === steps) break
    const a = i * 3
    indices.push(a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4)
  }
  return indexedSurface(vertices, indices)
}
const flightBlade = drillFlight()

const white = new THREE.MeshStandardMaterial({ color: 0xf0eace })
const amber = new THREE.MeshStandardMaterial({ color: 0xf4b52d })
const orange = new THREE.MeshStandardMaterial({ color: 0xe96d18 })

// Reuse the same silhouettes without assigning the enemies a player nation or unlock.
const enemyFittings: Record<string, { family: string; bands: number }> = {
  'hull.enemy.frigate': { family: 'フリゲート', bands: 1 },
  'hull.enemy.light-cruiser': { family: '軽巡洋艦', bands: 1 },
  'hull.enemy.heavy-cruiser': { family: '重巡洋艦', bands: 3 },
  'hull.enemy.aa-cruiser': { family: '防空巡洋艦', bands: 2 },
  'hull.enemy.battlecruiser': { family: '巡洋戦艦', bands: 1 },
  'hull.enemy.battleship': { family: '戦艦', bands: 2 },
  'hull.enemy.super-battleship': { family: '超弩級戦艦', bands: 3 },
  'hull.enemy.light-carrier': { family: '空母', bands: 1 },
  'hull.enemy.carrier': { family: '空母', bands: 3 },
  'hull.enemy.aviation-battleship': { family: '航空戦艦', bands: 2 },
  'hull.enemy.submarine': { family: '潜水艦', bands: 1 },
  'hull.enemy.submarine-carrier': { family: '潜水空母', bands: 2 },
}

export function runwayEnd(hull: HullCatalogEntry) {
  const family = (hull.national ?? enemyFittings[hull.templateId])?.family
  return family === '空母' ? .45 : family === '航空戦艦' || family === '潜水空母' ? -.1 : undefined
}

export function hasFlightDeck(hull: HullCatalogEntry) {
  return runwayEnd(hull) !== undefined
}

// Prototype breakwaters and boats require a continuous surface deck.
export function supportsDeckFittings(hull: HullCatalogEntry) {
  if (!hull.national) return true
  return !hasFlightDeck(hull) && hull.national.family !== '潜水艦' &&
    !hull.name.includes('双胴') && !hull.name.includes('アヒル') && !bowDrill(hull)
}

export function enemyDeckLayout(hull: HullCatalogEntry) {
  const family = enemyFittings[hull.templateId]?.family
  if (family === '潜水艦' || family === '潜水空母') return 'submarine'
  if (family === '空母') return 'carrier'
  if (family === '航空戦艦') return 'hybrid'
}

// Level flight deck above the forecastle, measured from the waterline in freeboards.
export function flightDeckHeight(layout: ReturnType<typeof enemyDeckLayout>) {
  return layout === 'carrier' ? 1.68 : 1.35
}

/** All additional fittings stay inside the shell group. They never introduce
 * extra weapon pivots or change the traverse clearance of a saved design. */
export function finishedHull(hull: HullCatalogEntry, frame: Frame) {
  const shell = hullShell(frame)
  const info = hull.national ?? enemyFittings[hull.templateId]
  if (!info) return shell
  const { paint, bands } = 'country' in info ? liveries[info.country] ?? { paint: 0x687a84, bands: 1 }
    : { paint: 0x687a84, bands: info.bands }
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
  if (info.family === '防空巡洋艦') {
    add('radar-mast', -.045, 2.8, 0, .011, 3.6, .09, MATERIALS.metal)
    add('search-radar', -.045, 4.65, 0, .017, .53, .85, MATERIALS.armor)
    add('radar-edge', -.045, 4.94, 0, .018, .05, .86, white)
  }
  const end = runwayEnd(hull)
  const flight = end !== undefined
  const layout = enemyDeckLayout(hull)
  const flat = flight && layout !== undefined
  const lift = flat ? flightDeckHeight(layout) - 1.015 : 0
  if (flight) {
    const length = end + .47
    function runway(name: string, start: number, stop: number, y: number, z: number,
      height: number, width: number, material: THREE.Material) {
      if (flat) add(name, (start + stop) / 2, y + lift, z, stop - start, height, width, material)
      else strip(name, start, stop, y, z, height, width, material)
    }
    if (flat) add('hangar', (end - .47) / 2, .79 + lift / 2, 0, length * .88, lift + .2, .78, MATERIALS.metal)
    runway('flight-deck', -.47, end, .93, 0, .17, 1, MATERIALS.armor)
    for (const side of [-1, 1]) {
      runway('deck-edge', -.465, end - .005, 1.024, side * .455, .012, .018, white)
    }
    for (let x = -.44; x < end - .02; x += .055) {
      runway('landing-guide', x, x + .03, 1.024, -.25, .013, .027, amber)
    }
    add('island', end - length * .38, 1.44 + lift, .41, .076, .88, .145, MATERIALS.metal)
    add('control-room', end - length * .38, 1.96 + lift, .41, .086, .17, .166, MATERIALS.glass)
    add('island-roof', end - length * .38, 2.09 + lift, .41, .09, .09, .17, white)
  }
  const drill = bowDrill(hull)
  if (drill) {
    const length = drill.reach + .012
    const center = .488 + length / 2
    const height = drill.diameter * w / deck
    add('drill-hub', .47, .88, 0, .052, height * .9, drill.diameter * .9, MATERIALS.metal, collar)
    add('drill-band', .482, .88, 0, .009, height * .93, drill.diameter * .93, amber, collar)
    const rotor = new THREE.Group()
    rotor.name = 'drill-rotor'
    rotor.position.set(center * l, .88 * deck, 0)
    rotor.add(
      add('drill', 0, 0, 0, length, height, drill.diameter, MATERIALS.armor, cone),
      add('drill-ridge', 0, 0, 0, length, height, drill.diameter, cuttingEdge, flightBlade),
    )
    fittings.add(rotor)
  } else if (duck) {
    add('duck-head', .444, 2.02, 0, .104, 2.9, .96, amber, oval)
    add('bill', .49, 1.86, 0, .061, .51, .59, orange, oval)
    for (const side of [-1, 1]) add('eye', .464, 2.55, side * .405, .014, .41, .13, MATERIALS.dark, oval)
  }
  for (let i = 0; i < bands; i++) {
    add('recognition-band', -.413 + i * .009, flight ? 1.026 + lift : 1.012, 0, .005, .017, .49, white)
  }
  shell.add(fittings)
  return shell
}
