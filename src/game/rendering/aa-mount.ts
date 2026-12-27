import * as THREE from 'three'
import { MODEL_UNITS_PER_METRE } from '../data/ship-dimensions'
import { barrelCount } from './barrel-layout'
import { MountParts } from './mount-parts'

// Period-inspired open mounts. The unnamed heavy AA battery is represented
// by a larger 57 mm clip-fed mounting. This is a visual approximation only.
function boreMM(id: string) {
  if (id === 'weapon.aa.yamato.25mm') return 25
  if (id === 'weapon.secondary.pulse.30mm') return 30
  if (id === 'weapon.aa.cruiser') return 40
  if (id === 'weapon.aa.heavy') return 57
  const size = /^weapon\.aa\.(?:(?:machinegun|autocannon|allround|vulcan)\.)?(\d+)mm(?:\.|$)/.exec(id)
  return size ? Number(size[1]) : undefined
}

const shield = new THREE.MeshStandardMaterial({ color: 0x788588, roughness: .74, metalness: .19 })
const steel = new THREE.MeshStandardMaterial({ color: 0x424e54, roughness: .54, metalness: .48 })
const black = new THREE.MeshStandardMaterial({ color: 0x20282d, roughness: .5, metalness: .37 })
const brass = new THREE.MeshStandardMaterial({ color: 0xad8241, roughness: .54, metalness: .53 })

function shieldWing(width: number, side: number) {
  // Clip the upper corner above the folded return plate.
  const panel = new THREE.BoxGeometry(width, .62, .048, 2)
  const vertices = panel.getAttribute('position')
  for (let i = 0; i < vertices.count; i++) {
    const x = side * vertices.getX(i)
    if (x === 0) vertices.setX(i, side * width * .21)
    if (x > 0 && vertices.getY(i) > 0) vertices.setY(i, .172)
  }
  panel.computeVertexNormals()
  return panel
}

// Source geometry is in metres. Each small family keeps its own feed system
// and jacket while the bore and barrel pitch remain unchanged across counts.
function buildBattery(mm: number, count: number) {
  const diameter = mm / 1000
  const drum = mm <= 20
  const waterCooled = mm >= 37
  const single = drum && count === 1
  const axis = single ? 1.32 : waterCooled ? 1.55 : 1.24
  const pitch = drum ? .4 : waterCooled ? .52 + 5 * diameter : .31 + 4 * diameter
  const span = pitch * (count - 1)
  const width = span + (single ? 1.16 : waterCooled ? 1.92 : 1.54)
  const radius = Math.min(width * .45, waterCooled ? 1.31 : .92)
  const base = new MountParts()
  const bearing = (r: number, h: number, y: number, material: THREE.Material) =>
    base.add(material, new THREE.CylinderGeometry(r, r, h, 24), 0, y, 0)
  bearing(single ? .32 : radius * .82, .13, .065, steel)
  bearing(single ? .25 : radius * .76, .066, .15, black)
  if (single) {
    base.add(shield, new THREE.CylinderGeometry(.092, .21, .92, 16), 0, .63, 0)
  } else {
    bearing(radius, .094, .217, shield)
    base.box(steel, span + pitch, axis - .55, .65, 0, axis / 2 - .025, 0)
    base.box(steel, span + pitch + .62, .094, .23, 0, .316, .35)
  }
  base.box(steel, span + pitch, .18, .52, 0, axis - .27, 0)
  base.add(black, new THREE.CylinderGeometry(.084, .084, span + pitch + .1, 12).rotateZ(Math.PI / 2), 0, axis - .06, 0)

  // The front shield is split around the elevation slots. Each side includes
  // a folded wing and a handwheel behind the trunnion.
  const face = waterCooled ? -.69 : -.44
  const wing = (width - span - pitch * .62) / 2
  base.box(shield, width, .314, .048, 0, axis - .406, face)
  for (let i = 1; i < count; i++) {
    base.box(shield, pitch * .38, .58, .048, (i - count / 2) * pitch, axis + .041, face)
  }
  for (const side of [-1, 1]) {
    const x = side * (span + pitch) / 2
    base.box(steel, .071, .083, -face, x * .82, axis - .316, face / 2)
    const wingX = side * (width - wing) / 2
    const slitX = wingX - side * wing * .07
    base.add(shield, shieldWing(wing, side), wingX, axis + .061, face)
    base.box(steel, .032, .61, .025, wingX - side * (wing / 2 - .02), axis + .06, face - .033)
    base.box(steel, wing * .48, .084, .031, slitX, axis + .176, face - .03)
    base.box(black, wing * .41, .044, .013, slitX, axis + .176, face - .048)
    base.box(shield, wing * .54, .023, .082, slitX, axis + .224, face - .053)
    for (const offset of [-.33, .33]) {
      base.add(steel, new THREE.CylinderGeometry(.029, .029, .024, 6).rotateX(Math.PI / 2),
        wingX + offset * wing, axis - .399, face - .032)
    }
    base.add(shield, new THREE.BoxGeometry(.044, .85, .32).rotateY(-side * .47),
      side * (width / 2 - .072), axis - .112, face + .135)
    base.box(steel, .085, .42, .24, x, axis - .116, 0)
    const wheelX = x + side * .072
    base.add(black, new THREE.TorusGeometry(.127, .016, 5, 14).rotateY(Math.PI / 2), wheelX, axis - .06, 0)
    base.box(black, .038, .25, .022, wheelX, axis - .06, 0)
    base.box(black, .038, .022, .25, wheelX, axis - .06, 0)
    base.box(steel, .095, .034, .034, x + side * .108, axis - .06, .115)
    if (!single) {
      base.box(steel, .09, .42, .09, x + side * .26, .45, .35)
      base.box(black, .31, .062, .34, x + side * .26, .68, .35)
      base.box(steel, .33, .061, .34, x + side * .26, .316, -.26)
      base.box(steel, .072, .075, .71, x + side * .26, .316, .04)
    }
  }
  // Ring sight and its support on the left shoulder.
  const sightX = -(span + pitch) / 2
  base.box(steel, .035, .38, .04, sightX, axis + .25, .06)
  base.add(black, new THREE.TorusGeometry(.099, .012, 5, 16), sightX, axis + .49, .06)
  base.box(black, .19, .009, .009, sightX, axis + .49, .06)
  base.box(black, .009, .19, .009, sightX, axis + .49, .06)

  const model = new THREE.Group()
  model.name = drum ? 'aa-drum' : waterCooled ? 'aa-clip' : 'aa-magazine'
  model.add(base.build('gun-turret-housing'))
  const channel = barrelTemplate(diameter, axis, { single, drum, waterCooled })
  for (let i = 0; i < count; i++) {
    const unit = channel.clone()
    unit.name = 'gun-barrel-' + (i + 1)
    unit.position.x = i * pitch - span / 2
    model.add(unit)
  }
  model.scale.setScalar(MODEL_UNITS_PER_METRE)
  return { model, width: radius * 2 * MODEL_UNITS_PER_METRE }
}

// Changing barrel count widens the carriage, but only a single drum gun
// changes its axis and adds hand grips.
const barrels = new Map<string, THREE.Group>()
function barrelTemplate(diameter: number, axis: number, feed: { single: boolean; drum: boolean; waterCooled: boolean }) {
  const key = diameter + '/' + axis
  const cached = barrels.get(key)
  if (cached) return cached
  const tube = new MountParts()
  const { single, drum, waterCooled } = feed
  const length = diameter * (drum ? 70 : waterCooled ? 56.25 : 60)
  const receiverLength = drum ? .81 : waterCooled ? 1.44 : .796
  const root = waterCooled ? -.32 : -.16
  const muzzle = root - length
  tube.box(steel, diameter * 6, .205, receiverLength, 0, axis, root + receiverLength / 2)
  tube.box(black, diameter * 5.4, .152, .12, 0, axis, root + receiverLength - .048)
  for (const side of [-1, 1]) {
    tube.box(black, .026, .066, receiverLength * .64, side * diameter * 3, axis + .02, root + receiverLength / 2)
    if (single) {
      tube.box(steel, .064, .046, .17, side * .079, axis, .61)
      tube.box(black, .044, .205, .044, side * .095, axis - .047, .68)
    }
  }
  tube.tube(black, diameter, length - .12, 0, axis, root - (length - .12) / 2, diameter * 1.17)
  tube.tube(steel, diameter, .12, 0, axis, muzzle + .06, diameter * 1.58)
  if (waterCooled) {
    tube.disc(shield, diameter * 2.25, length * .61, 0, axis, root - length * .305)
    tube.disc(steel, diameter * 2.47, .094, 0, axis, root - length * .61)
    tube.box(black, .31, .35, .51, 0, axis + .18, .18)
    for (let i = 0; i < 4; i++) tube.disc(brass, diameter * .57, .385, 0, axis + .375 + i * diameter * 1.25, .18)
  } else {
    tube.disc(steel, diameter * 1.85, .52, 0, axis, root - .26)
    for (let i = 0; i < 6; i++) tube.disc(black, diameter * 2.1, .022, 0, axis, root - .36 - i * .048)
    if (drum) {
      tube.disc(black, .174, .195, 0, axis + .214, .17)
      tube.disc(steel, .128, .216, 0, axis + .214, .17)
      tube.disc(black, .044, .227, 0, axis + .214, .17)
    } else {
      tube.add(black, new THREE.BoxGeometry(.118, .434, .224).rotateX(-.19), 0, axis + .283, .134)
      tube.box(steel, .162, .085, .27, 0, axis + .124, .167)
    }
  }
  const channel = tube.build('gun-barrel-1')
  barrels.set(key, channel)
  return channel
}

const templates = new Map<string, ReturnType<typeof buildBattery>>()

export function aaMount(id: string, count: number) {
  const mm = boreMM(id)
  if (!mm) return undefined
  const n = barrelCount('aa', count)
  const key = mm + '/' + n
  let template = templates.get(key)
  if (!template) {
    template = buildBattery(mm, n)
    templates.set(key, template)
  }
  const model = new THREE.Group()
  model.add(template.model.clone())
  return { model, width: template.width }
}
