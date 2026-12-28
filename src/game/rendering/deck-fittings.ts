import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { MODEL_UNITS_PER_METRE as metre } from '../data/ship-dimensions'
import { BLENDER_REFERENCE_LENGTH } from './blender-battleship'
import { bowSheer, indexedSurface } from './naval-geometry'
import type { shipFrame } from './weapon-model'

const finish = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .73, metalness: .12 })
const grey = 0x708087, edge = 0x99a6a7, dark = 0x27353b, teak = 0x916c49

// Bake the different finishes into one fixed mesh per assembly.
function paint(g: THREE.BufferGeometry, hex: number) {
  const color = new THREE.Color(hex)
  const rgb = new Float32Array(g.getAttribute('position').count * 3)
  for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i)
  return g.deleteAttribute('uv').setAttribute('color', new THREE.BufferAttribute(rgb, 3))
}

function block(color: number, x: number, y: number, z: number, l: number, h: number, w: number) {
  return paint(new THREE.BoxGeometry(l, h, w).translate(x, y, z), color)
}

// One unit long. The flared sides meet a raked stem at +X and a narrow
// transom at -X. Each successive strake shares a chine with its neighbour.
function launch() {
  const stations = [
    [-.5, .071, .141], [-.42, .099, .132], [-.25, .12, .128], [.05, .125, .128],
    [.22, .107, .134], [.36, .07, .147], [.45, .032, .163], [.5, 0, .175],
  ] as const
  const parts: THREE.BufferGeometry[] = []
  for (const side of [-1, 1]) {
    const rows = stations.map(([x, w, h]) => {
      const z = w * side
      return [
        [x * .86, h - .128, 0], [x * .93, h - .093, z * .77],
        [x, h - .017, z], [x, h, z], [x, h, z * .87],
        [x * .95, h - .065, z * .7], [x * .95, h - .065, 0],
      ]
    })
    for (const [i, tint] of [dark, grey, dark, edge, grey, teak].entries()) {
      const points: number[] = [], indices: number[] = []
      for (const row of rows) {
        const n = points.length / 3
        points.push(...row[i]!, ...row[i + 1]!)
        if (n) indices.push(n - 2, n, n + 1, n - 2, n + 1, n - 1)
      }
      parts.push(paint(indexedSurface(points, side < 0 ? indices.reverse() : indices), tint))
    }
    const cap = rows[0]!
    const faces = [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6]
    parts.push(paint(indexedSurface(cap.flat(), side < 0 ? faces.reverse() : faces), grey))
  }
  // Thwarts, glazed steering shelter, roof and raised foredeck.
  for (const x of [-.36, -.24, -.12]) parts.push(block(teak, x, .116, 0, .048, .012, .196))
  parts.push(block(edge, .096, .112, 0, .258, .086, .173))
  parts.push(block(0x223942, .096, .176, 0, .24, .044, .164))
  for (const x of [-.024, .096, .216]) parts.push(block(grey, x, .176, 0, .013, .045, .169))
  parts.push(block(0xd2c7aa, .096, .204, 0, .277, .017, .196))
  parts.push(block(teak, .293, .127, 0, .14, .024, .105))
  return mergeGeometries(parts)
}

const launchHull = launch()
// Fixed galleries use the same two clearance volumes as the former canvas
// cover and hull. A new cabin or a small change to the bow cannot block guns.
const galleryBoat = mergeGeometries([
  launchHull.clone().scale(.68, .68, .68).translate(.195, .047, 0),
  ...[-.009, .399].map(x => block(dark, x, .14, 0, .008, .065, .008)),
])
galleryBoat.userData.clearanceGeometry = mergeGeometries([
  new THREE.SphereGeometry(1, 16, 8).scale(.34, .088, .101).translate(.195, .111, 0),
  new THREE.SphereGeometry(1, 16, 8).scale(.326, .044, .093).translate(.195, .158, 0),
])

export function galleryLaunch(offset: number) {
  const mesh = new THREE.Mesh(galleryBoat, finish)
  mesh.name = 'motor-launch'
  mesh.position.z = offset
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

// Dimensions in metres. A ventilated machinery casing with hoisting davits
// either side. The cruiser boats project aft alongside its wider funnel.
function boatDeck(cruiser: boolean) {
  const l = cruiser ? 5.8 : 8.6, w = cruiser ? 6.6 : 3.7
  const x = cruiser ? -2 : 0, z = cruiser ? 5.36 : 3.31
  const length = cruiser ? 9.4 : 8
  const parts = [
    block(dark, 0, .16, 0, l + .18, .32, w + .16),
    block(grey, 0, 1.17, 0, l, 2, w),
    block(edge, 0, 2.21, 0, l + .24, .13, w + .25),
    block(dark, .18 * l, 2.38, 0, 1.52, .28, 1.29),
    block(grey, .18 * l, 2.57, 0, 1.7, .15, 1.44),
  ]
  for (const side of [-1, 1]) {
    const wall = w * side * .5
    const boat = z * side
    parts.push(launchHull.clone().scale(length, length, length).translate(x, .5, boat))
    for (const at of [-1, 1]) {
      const lift = x + at * length * .29
      const post = boat - side * (length * .125 + .18)
      parts.push(block(grey, lift, .37, boat, .22, .74, length * .17))
      parts.push(block(grey, lift, 1.51, post, .18, 3.02, .18))
      parts.push(block(edge, lift, 3.03, (boat + post) / 2, .16, .18, Math.abs(boat - post) + .24))
      parts.push(block(dark, lift, 2.26, boat, .05, 1.54, .05))
      parts.push(block(dark, lift, 2.91, boat, .22, .28, .14))
      const vent = at * l * .24
      parts.push(block(dark, vent, 1.24, wall, 1.7, 1.12, .12))
      for (let i = 0; i < 5; i++) parts.push(block(edge, vent, .8 + .21 * i, wall + side * .08, 1.74, .08, .13))
    }
    parts.push(block(edge, 0, 3.16, wall, l, .057, .057))
    for (let i = -2; i <= 2; i++) parts.push(block(edge, l * i / 4, 2.7, wall, .065, .92, .065))
    const vent = new THREE.CylinderGeometry(.28, .33, .74, 10).translate(-.29 * l, 2.61, side * .75)
    parts.push(paint(vent, grey))
    parts.push(paint(new THREE.CylinderGeometry(.38, .47, .25, 10).translate(-.29 * l, 3, side * .75), edge))
  }
  const mesh = new THREE.Mesh(mergeGeometries(parts), finish)
  mesh.name = 'boat-deck'
  mesh.castShadow = mesh.receiveShadow = true
  mesh.scale.setScalar(metre)
  return mesh
}

const decks = new Map<string, THREE.Mesh>()
type Frame = ReturnType<typeof shipFrame>

// A V-shaped breakwater aft of the windlasses. Its foot follows the rising
// forecastle, with the triangular knees on the sheltered side of each plate.
function breakwater({ l, w, h }: Frame) {
  const L = l / metre, span = w / metre * .254
  const height = Math.min(1.26, span * .31)
  const deck = (x: number) => (h * .44 + bowSheer(.5 + x / L, h)) / metre + L * .005 / BLENDER_REFERENCE_LENGTH
  const parts: THREE.BufferGeometry[] = []
  const nose = L * .356, sweep = span * .68
  const bays = Math.ceil(span / 1.6)
  for (const side of [-1, 1]) {
    for (let i = 0; i < bays; i++) {
      const t = (i + .5) / bays
      const x = nose - sweep * t, z = side * span * t
      const width = Math.hypot(sweep, span) / bays + .025
      const yaw = -side * Math.atan2(span, -sweep)
      const pitch = Math.atan((deck(nose - sweep * (i + 1) / bays) - deck(nose - sweep * i / bays)) / width)
      const y = deck(x)
      const panel = (color: number, dy: number, depth: number, thickness: number) =>
        block(color, 0, 0, 0, width, depth, thickness).rotateZ(pitch).rotateY(yaw).translate(x, y + dy, z)
      parts.push(panel(grey, height * .48, height + .03, .094), panel(edge, height, .085, .19))
      const knee = block(grey, 0, 0, 0, .76 * height, height, .082)
      const pos = knee.getAttribute('position')
      for (let n = 0; n < pos.count; n++) {
        if (pos.getY(n) > 0 && pos.getX(n) < 0) pos.setX(n, .29 * height)
      }
      knee.computeVertexNormals()
      parts.push(knee.translate(x - .38 * height, y + height * .49, z))
    }
    // Port and starboard deck access with coamings, lids and hinges.
    const x = nose - sweep - .32, y = deck(x), z = side * span * .45
    parts.push(block(dark, x, y + .1, z, .98, .35, .88), block(grey, x, y + .31, z, 1.1, .09, 1))
    for (const dz of [-.29, .29]) parts.push(block(edge, x + .43, y + .38, z + dz, .16, .07, .17))
  }
  const mesh = new THREE.Mesh(mergeGeometries(parts), finish)
  mesh.name = 'foredeck-breakwater'
  mesh.castShadow = mesh.receiveShadow = true
  mesh.scale.setScalar(metre)
  return mesh
}

export function addDeckFittings(ship: THREE.Group, frame: Frame) {
  const key = `bow/${frame.l}/${frame.w}/${frame.h}`
  if (!decks.has(key)) decks.set(key, breakwater(frame))
  fitOnDeck(ship, decks.get(key)!.clone())
  if (frame.shape === 'destroyer' || frame.shape === 'cruiser') addBoatDeck(ship, frame.shape)
}

/** Use the free space next to an installed funnel. Reject the entire assembly
 * if it would clip a custom loadout or the swept radius of a gun. */
function addBoatDeck(ship: THREE.Group, kind: 'destroyer' | 'cruiser') {
  const stack = ship.children.find(part => part.visible && part.userData.category === 'funnel')
  if (!stack?.getObjectByName('national-funnel') || stack.getObjectByName('yamato-funnel-fittings')) return
  const cruiser = kind === 'cruiser'
  if (!decks.has(kind)) decks.set(kind, boatDeck(cruiser))
  const deck = decks.get(kind)!.clone()
  const casing = new THREE.Box3().setFromObject(stack)
  deck.position.set(cruiser ? casing.max.x + 3.3 * metre : casing.min.x - 4.75 * metre, stack.position.y, stack.position.z)
  const area = new THREE.Box3().setFromObject(deck)
  // Keep the cradles on the parallel, level portion of the weather deck.
  const { waterlineLength: l, waterlineBeam: w } = ship.userData
  if (area.min.x < -.19 * l || area.max.x > .075 * l || Math.max(-area.min.z, area.max.z) > .46 * w) return
  if (cruiser && Math.max(casing.max.z - stack.position.z, stack.position.z - casing.min.z) > 3.75 * metre) return
  fitOnDeck(ship, deck, stack)
}

function fitOnDeck(ship: THREE.Group, deck: THREE.Mesh, stack?: THREE.Object3D) {
  const area = new THREE.Box3().setFromObject(deck)
  for (const part of ship.children) {
    if (part === stack || !part.visible || !(part.userData.category || part.userData.weaponId || part.name.startsWith('gun-pedestal-'))) continue
    const box = new THREE.Box3()
    if (part.userData.weaponId) {
      // Selecting a weapon draws a large ring, but does not occupy more deck.
      part.updateWorldMatrix(true, false)
      for (const child of part.children) if (child.name !== 'selection-ring') box.expandByObject(child)
    } else box.setFromObject(part)
    if (box.isEmpty()) continue
    if (area.intersectsBox(box)) return
    if (part.userData.canTraverse) {
      const { x, z } = part.position
      const radius = Math.hypot(Math.max(box.max.x - x, x - box.min.x), Math.max(box.max.z - z, z - box.min.z))
      if (area.distanceToPoint(part.position) < radius) return
    }
  }
  // Parent to the shell so the optional scenic detail is never a firing obstacle.
  const hull = ship.getObjectByName('blender-hull')!
  deck.position.divide(hull.scale)
  deck.scale.divide(hull.scale)
  hull.add(deck)
}
