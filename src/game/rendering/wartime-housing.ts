import * as THREE from 'three'
import { MountParts } from './mount-parts'
import { navalPaintFinish, plateUV } from './naval-finish'

const finish = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: .68, metalness: .25 })
const paint = finish(0x849195)
const plating = navalPaintFinish(0x8a979a)
const edge = finish(0x58666d)
const dark = finish(0x18272f)
const roof = finish(0x95a1a2)
const templates = new Map<string, THREE.Group>()

// Horizontal sections in fractions of the housing envelope. Forward is -Z.
// Split normals at the knuckles so each armour plate catches the light separately.
function plates(w: number, h: number, d: number, rows: [number, number, number, number, number, number, number][]) {
  const rings = rows.map(([level, beam, nose, flat, shoulder, stern, rear]) => {
    const x = beam * w / 2, y = level * h
    const half: [number, number][] = [[flat * x, -nose], [x, -shoulder], [x, stern - .07], [rear * x, stern]]
    const port = half.slice().reverse().map(([a, b]) => [-a, b] as const)
    return [...port, ...half].map(([a, b]) => new THREE.Vector3(a, y, b * d))
  })
  // Cut the crown back inside its original envelope. The lower edge of the
  // bevel follows the rake of each plate, including the sloping gun face.
  const crown = rings.pop()!, shoulder = rings.at(-1)!
  const centre = new THREE.Box3().setFromPoints(crown).getCenter(new THREE.Vector3())
  rings.push(crown.map((p, i) => p.clone().lerp(shoulder[i]!, .13)),
    crown.map(p => p.clone().lerp(centre, .055)))
  // The foot keeps the original corners for the traverse envelope at any
  // bearing. Blend the upright chamfers out just above the gun race.
  const foot = rings[0]!
  rings[0] = foot.map((p, i) => p.clone().lerp(rings[1]![i]!, .10))
  const sections = rings.map(ring => ring.flatMap((p, i) => {
    const cut = (q: THREE.Vector3) => p.clone().lerp(q, Math.min(.24, h * .035 / p.distanceTo(q)))
    return [cut(ring[(i + ring.length - 1) % ring.length]!), cut(ring[(i + 1) % ring.length]!)]
  }))
  const xyz: number[] = [], indices: number[] = []
  function face(points: THREE.Vector3[]) {
    const offset = xyz.length / 3
    for (const point of points) xyz.push(point.x, point.y, point.z)
    for (let i = 2; i < points.length; i++) indices.push(offset, offset + i - 1, offset + i)
  }
  face(foot)
  const lower = sections[0]!
  for (let i = 0; i < foot.length; i++) {
    const j = (i + 1) % foot.length
    face([foot[i]!, lower[2 * i]!, lower[2 * i + 1]!])
    face([foot[i]!, lower[2 * i + 1]!, lower[2 * j]!, foot[j]!])
  }
  for (let k = 1; k < sections.length; k++) {
    const lower = sections[k - 1]!, upper = sections[k]!
    for (let i = 0; i < lower.length; i++) {
      const j = (i + 1) % lower.length
      face([lower[i]!, upper[i]!, upper[j]!, lower[j]!])
    }
  }
  face(sections.at(-1)!.slice().reverse())
  const shape = new THREE.BufferGeometry()
  shape.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
  shape.setIndex(indices)
  shape.computeVertexNormals()
  return shape
}

export function wartimeHousing(mm: number, w: number, h: number, d: number, axes: number[]) {
  const key = [mm, w, h, d, ...axes].join('/')
  const cached = templates.get(key)
  if (cached) return cached.clone()
  const light = mm <= 140, heavy = mm > 280, massive = mm >= 430
  const quad = heavy && axes.length === 4
  const single = axes.length === 1
  const parts = new MountParts()
  const bearing = Math.min(w, d) * .45
  for (const [material, r, y, height] of [[edge, .96, .085, .17], [dark, 1, .17, .052], [paint, 1.02, .207, .038]] as const) {
    parts.add(material, new THREE.CylinderGeometry(bearing * r, bearing * r, height * h, 32), 0, y * h, 0)
  }
  // Thin destroyer shields, long cruiser gunhouses and heavily raked capital ship faces.
  const flat = Math.max((Math.abs(axes[0]!) * 2 + .0056 * mm) / w, light ? single ? .52 : .7 : heavy ? .81 : .65)
  const shoulder = light ? .22 : heavy ? .29 : .12
  const rear = light ? .68 : massive ? .65 : .88
  const slope = light ? .37 : quad ? .39 : massive ? .24 : heavy ? .29 : .32
  const crown = light ? .94 : massive ? .76 : quad ? .93 : .86
  const armor = plates(w, h, d, [
    [.21, 1, .5, flat, shoulder, .5, rear],
    [.61, 1, .467, flat, shoulder, .5, rear],
    [light ? .78 : .65, .99, .45, flat, shoulder, .49, rear],
    [1, crown, slope, flat, Math.min(slope - .04, shoulder), light ? .45 : .47, rear],
  ])
  // Gunhouse geometry is in metres, unlike the normalized bridge template.
  plateUV(armor, 1 / 12, 1 / 20)
  const shell = new THREE.Mesh(armor, plating)
  shell.castShadow = shell.receiveShadow = true
  shell.name = light ? 'destroyer-shield' : !heavy ? 'cruiser-armor' : quad ? 'quad-armor' : massive ? 'superheavy-armor' : 'heavy-armor'
  const box = (material: THREE.Material, x: number, y: number, z: number, width: number, height: number, depth: number) =>
    parts.box(material, width * w, height * h, depth * d, x * w, y * h, z * d)
  // Clipped corners leave room for the adjacent sight hoods and hatches.
  const lid = (material: THREE.Material, x: number, y: number, z: number, width: number, height: number, depth: number) => {
    const plate = new THREE.CylinderGeometry(1, 1, height * h, 8, 1, false, Math.PI / 8)
    const diameter = 2 * Math.cos(Math.PI / 8)
    parts.add(material, plate.scale(width * w / diameter, 1, depth * d / diameter), x * w, y * h, z * d)
  }
  const slot = mm * .00555 / w
  const rise = (light ? .22 : .35) * h, run = (.45 - slope) * d
  const stripHeight = Math.hypot(rise, run), stripAngle = Math.atan2(run, rise)
  const faceStrip = (material: THREE.Material, x: number, width: number, depth: number) => {
    const strip = new THREE.BoxGeometry(width * slot * w, stripHeight, depth * d)
    parts.add(material, strip.rotateX(stripAngle), x, (light ? .89 : .825) * h, -(.45 + slope) * d / 2)
  }
  for (const axis of axes) {
    const x = axis / w
    // A dark embrasure surrounds the canvas blast bag and follows the face slope.
    box(dark, x, .59, -.454, slot, light ? .38 : .28, .058)
    faceStrip(edge, axis, 1, .017)
    for (const side of [-1, 1]) faceStrip(roof, axis + side * .461 * slot * w, .078, .032)
    if (!light) {
      lid(edge, x, 1.009, -.136, slot * .68, .021, .112)
      lid(paint, x, 1.022, -.136, slot * .56, .01, .092)
      box(edge, x, 1.028, -.08, slot * .33, .018, .015)
    }
  }
  if (light) {
    // Individual sighting hood and hinged access hatch on the roof.
    box(paint, -.22, 1.041, .025, .18, .104, .23)
    box(dark, -.22, 1.052, -.093, .136, .035, .012)
    box(roof, -.22, 1.094, .025, .2, .020, .25)
    for (let i = -3; i <= 3; i++) box(dark, .066 * i, .39, .495, .014, .18, .019)
    parts.add(edge, new THREE.CylinderGeometry(.097 * w, .097 * w, .042 * h, 16), .17 * w, 1.02 * h, .19 * d)
    parts.add(roof, new THREE.CylinderGeometry(.082 * w, .082 * w, .021 * h, 16), .17 * w, 1.05 * h, .19 * d)
    box(edge, .17, 1.07, .19, .068, .021, .021)
    for (const x of [-.31, .31]) box(edge, x, 1.022, .24, .016, .05, .25)
  } else {
    // A transverse roof joint just aft of the sight hoods. Its raised edge
    // and recessed seam share the same batches as the hatches.
    box(edge, 0, 1, .115, crown * .925, .009, .009)
    box(roof, 0, 1.004, .123, crown * .925, .01, .007)
    // Protected sighting stations and transverse rangefinder with end windows.
    const y = massive ? .88 : .89
    const z = massive ? .3 : .22
    box(edge, 0, y, z, 1, .18, .13)
    for (const side of [-1, 1]) {
      lid(edge, side * .48, y - .126, z, .158, .057, .18)
      lid(paint, side * .48, y, z, .17, .265, .19)
      lid(roof, side * .48, y + .14, z, .17, .022, .205)
      const lens = .062 * h
      const hood = new THREE.CylinderGeometry(lens, lens * 1.3, .048 * d, 10)
      parts.add(edge, hood.rotateX(-Math.PI / 2), side * .505 * w, (y + .022) * h, (z - .102) * d)
      parts.add(dark, new THREE.CylinderGeometry(lens * .78, lens * .78, .01 * d, 10).rotateX(-Math.PI / 2),
        side * .505 * w, (y + .022) * h, (z - .122) * d)
      const x = side * (massive ? .29 : .315)
      box(paint, x, 1.039, .01, .092, .096, .167)
      box(dark, x, 1.054, -.076, .065, .035, .009)
      box(roof, x, 1.096, .01, .1, .02, .19)
    }
    if (heavy) {
      lid(edge, 0, 1.028, z, .59, .063, .149)
      lid(paint, 0, 1.06, z, .55, .025, .127)
      for (const x of [-.18, .18]) box(roof, x, 1.074, z, .019, .025, .13)
      for (const x of quad ? [-.145, .145] : [0]) box(edge, x, 1.018, .05, .112, .04, .125)
    } else {
      for (let i = 0; i < 4; i++) box(edge, 0, 1.02, .17 + i * .046, .24, .044, .023)
    }
  }
  for (const side of [-1, 1]) {
    // Side access door, coaming and ladder rungs below the roof overhang.
    box(edge, side * .498, .432, .19, .004, .31, .145)
    box(paint, side * .5, .432, .19, .006, .276, .125)
    for (const y of [.35, .51]) box(edge, side * .505, y, .251, .012, .048, .019)
    box(edge, side * .505, .432, .154, .013, .022, .044)
    // Keep the hand clearance of the destroyer kit's outboard ladder.
    const rung = light ? .52 : .51
    for (let i = 0; i < 4; i++) {
      const y = .31 + .085 * i
      box(edge, side * rung, y, .045, .01, .018, .066)
      for (const z of [.014, .076]) box(edge, side * (rung - .012), y, z, .026, .018, .006)
    }
  }
  // Raised hatch with an inset lid, clear of the optical stations.
  if (!light) {
    const radius = Math.min(d, w) * .046
    parts.add(edge, new THREE.CylinderGeometry(radius, radius, h * .038, 16), -.214 * w, 1.015 * h, .139 * d)
    parts.add(roof, new THREE.CylinderGeometry(radius * .8, radius * .8, h * .02, 16), -.214 * w, 1.04 * h, .139 * d)
  }
  const group = parts.build('gun-turret-housing')
  group.add(shell)
  templates.set(key, group)
  return group.clone()
}
