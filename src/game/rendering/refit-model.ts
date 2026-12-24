import * as THREE from 'three'
import { refitAppearance } from '../data/refit-appearance'
import { BLENDER_REFERENCE_LENGTH as L } from './blender-battleship'
import { bowSheer } from './naval-geometry'
import type { ShipDesignerPreviewConfig } from './three-ship-designer-renderer'
import { MATERIALS, MOUNT_BEAM_SCALE, MOUNT_LENGTH_SCALE, shipFrame } from './weapon-model'

// Local units match the Blender kits. Keep these fittings separate from the
// permanent shell, weapon pivots and contact envelope.
const edge = new THREE.MeshStandardMaterial({ color: 0xb6bdb9, roughness: .62 })
const windowGlass = new THREE.MeshStandardMaterial({ color: 0x174252, roughness: .22 })
const { armor, metal } = MATERIALS
const cube = new THREE.BoxGeometry()
const drum = new THREE.CylinderGeometry(.5, .5, 1, 12)
const dome = new THREE.SphereGeometry(.5, 12, 8)

function fittings(group: THREE.Group) {
  return (x: number, y: number, z: number, length: number, height: number, width: number,
    material: THREE.Material, geometry: THREE.BufferGeometry = cube) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.scale.set(length, height, width)
    mesh.position.set(x, y, z)
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
    return mesh
  }
}

function hullBelt(variant: number, beam: number, freeboard: number) {
  const belt = new THREE.Group()
  belt.name = 'frame-' + variant
  const add = fittings(belt)
  // Bevel both ends of each strake into the curved shell.
  function strake(x: number, y: number, length: number, height: number, projection: number, mat: THREE.Material) {
    const shape = new THREE.Shape()
    shape.moveTo(-length / 2, -.11)
    shape.lineTo(-length * .36, projection)
    shape.lineTo(length * .32, projection)
    shape.lineTo(length / 2, -.11)
    const plate = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false })
    plate.rotateX(Math.PI / 2)
    for (const side of [-1, 1]) {
      const panel = add(x, y + height / 2, side * beam / 2, 1, 1, side, mat, plate)
      panel.name = 'side-belt'
    }
  }
  switch (variant) {
    case 1: // reinforcement plate and vertical frames
      strake(-.4, .2, 6.2, .18, .047, metal)
      for (const side of [-1, 1]) for (let i = -3; i <= 3; i++) {
        add(i * .61 - .4, .2, side * (beam / 2 + .045), .065, .24, .046, edge)
      }
      break
    case 2: // single deep armoured belt
      strake(-.36, .15, 7.1, .36, .11, armor)
      strake(-.36, .32, 6.5, .038, .12, edge)
      break
    case 3: // long spray rail
      strake(.54, .18, 6.9, .085, .105, edge)
      break
    case 4: // stepped torpedo bulge and upper belt
      strake(-.46, .07, 7.6, .25, .18, armor)
      strake(-.46, .25, 6.9, .15, .135, metal)
      strake(-.46, .34, 6, .04, .095, edge)
      break
    case 5: // staggered twin chines
      strake(-1, .095, 6.2, .092, .15, armor)
      strake(.3, .25, 6.5, .067, .102, edge)
  }
  belt.scale.y = freeboard / .4
  return belt
}

function bridgeTop(variant: number, aft: boolean, roof: number) {
  const bridge = new THREE.Group()
  bridge.name = (aft ? 'aft-' : 'forward-') + variant
  const add = fittings(bridge)
  // The centre trunk extends through the original mast to the new gallery.
  add(0, roof / 2, 0, .23, roof, .29, metal, drum)
  add(0, roof, 0, .54, .052, .86, armor)
  add(0, roof + .082, 0, .43, .12, .65, windowGlass, drum)
  add(0, roof + .161, 0, .52, .044, .77, edge, drum)
  const y = roof + .18
  if (variant === 1) {
    // Open lookout and steering wings.
    for (const side of [-1, 1]) add(0, roof + .05, side * .405, .48, .105, .065, edge)
    add(0, y + .09, 0, .26, .18, .26, metal, drum)
    add(0, y + .182, 0, .36, .052, .36, edge, drum)
  } else if (variant === 2 || variant === 4) {
    // Optical rangefinder / paired anti-aircraft directors.
    const span = variant === 4 ? .73 : .57
    add(0, y + .08, 0, .34, .19, .34, metal, drum)
    add(0, y + .13, 0, .116, .105, span * 2, armor)
    for (const side of [-1, 1]) {
      add(0, y + .13, side * span, .21, .18, .16, edge, aft ? dome : cube)
      if (variant === 4) add(0, y + .25, side * .27, .22, .25, .21, metal, drum)
    }
    if (variant === 4) add(0, y + .36, 0, .28, .07, .84, edge)
  } else {
    add(0, y + .125, 0, .083, .25, .083, metal, drum)
    if (aft) {
      // Raked signal mast or twin electronic-countermeasure pods.
      add(0, y + .23, 0, .075, .065, .97, armor)
      for (const side of [-1, 1]) {
        if (variant === 3) add(0, y + .24, side * .37, .048, .5, .048, edge).rotation.z = .24
        else add(0, y + .28, side * .37, .35, .4, .35, edge, dome)
      }
    } else if (variant === 3) {
      add(0, y + .25, 0, .078, .28, .97, armor).rotation.z = .17
      for (const z of [-.39, -.13, .13, .39]) add(.05, y + .25, z, .028, .28, .025, edge).rotation.z = .17
    } else {
      add(0, y + .26, 0, .6, .51, .6, edge, dome)
      add(0, y + .26, 0, .61, .036, .61, armor, drum)
    }
  }
  return bridge
}

// Most initial designs have no separate aft bridge. Pick a gap on the
// centreline using only the saved layout so all views agree.
function freeStation(config: ShipDesignerPreviewConfig, rear: boolean, snow: boolean) {
  const occupied = [
    ...config.weapons.map(w => ({ mount: w.mount, radius: w.type === 'gun' ? .04 : .022 })),
    ...(config.structures ?? []).filter(s => !s.internal).map(s => ({ mount: s.mount, radius: s.footprint.length * MOUNT_LENGTH_SCALE })),
  ]
  let best = .19, clearance = -Infinity
  for (let i = snow ? 10 : 0; i <= 46; i++) {
    const distance = .1 + i * .005
    const x = rear ? -distance : distance
    let gap = .033
    for (const { mount, radius } of occupied) {
      if (Math.abs(mount.x) < .63) gap = Math.min(gap, Math.abs(x + mount.y * MOUNT_LENGTH_SCALE) - radius)
    }
    const score = gap - Math.abs(distance - .19) * .08
    if (score > clearance) { best = distance; clearance = score }
  }
  return rear ? -best : best
}

export function buildRefitModel(config: ShipDesignerPreviewConfig): THREE.Group {
  const model = new THREE.Group()
  model.name = 'refits'
  const { frame, forward, aft } = refitAppearance(config.refits)
  if (!frame && !forward && !aft) return model
  const { shape, l, w, h, profile } = shipFrame(config.hull, config.armorBonus)
  const snow = shape === 'yukimura'
  const scale = l / L
  model.scale.setScalar(scale)
  if (frame) model.add(hullBelt(frame, snow ? 2.06 : w / scale, h * .44 / scale))
  function place(variant: number, rear: boolean) {
    const part = snow ? undefined : config.structures?.find(s => s.category === 'bridge' && !s.internal && s.partId.includes('.rear.') === rear)
    const mount = part?.mount ?? config.towerMount
    const standalone = !part && (snow || rear || !!config.structures)
    const x = standalone ? freeStation(config, rear, snow) : -mount.y * (part ? MOUNT_LENGTH_SCALE : .36)
    const z = standalone ? 0 : mount.x * (part ? MOUNT_BEAM_SCALE : .34)
    const roof = profile.kind === 'destroyer' ? 1.53 : 1.79
    const top = bridgeTop(variant, rear, standalone ? 1.08 : roof)
    if (standalone) {
      // A freestanding bridge needs a deckhouse below its lookout gallery.
      const add = fittings(top)
      add(0, .19, 0, .43, .39, .58, metal)
      add(0, .39, 0, .46, .04, .64, edge)
      add(0, .5, 0, .37, .19, .49, metal)
      add(0, .63, 0, .38, .075, .51, windowGlass)
      add(0, .68, 0, .42, .035, .57, edge)
      add(0, .76, 0, .29, .13, .37, armor)
      for (const side of [-1, 1]) {
        add(0, .93, side * .205, .075, .31, .055, metal).rotation.x = side * .36
      }
    }
    top.position.set(x * L, (h * .44 + bowSheer(.5 + x, h)) / scale, z * w / scale)
    top.rotation.y = -(part?.rotation ?? 0) * Math.PI / 180
    if (rear) top.scale.set(.8, standalone ? 1 : .72, .8)
    model.add(top)
  }
  if (forward) place(forward, false)
  if (aft) place(aft, true)
  return model
}
