import * as THREE from 'three'
import { modelDimensions, MODEL_UNITS_PER_METRE } from '../data/ship-dimensions'
import { starterGun } from '../data/weapon-catalog'
import { metricArmament } from './metric-armament'
import { navalHull, bowSheer } from './naval-geometry'
import type { ShipDesignerPreviewConfig } from './three-ship-designer-renderer'
import { addWeapon, MATERIALS, MOUNT_LENGTH_SCALE, shipFrame } from './weapon-model'

const box = new THREE.BoxGeometry()
const ivory = new THREE.MeshStandardMaterial({ color: 0xebe4c7 })
const oxide = new THREE.MeshStandardMaterial({ color: 0xb4492c })
const canvas = new THREE.MeshStandardMaterial({ color: 0xca923d })
const hulls = new Map<string, THREE.BufferGeometry>()

// Same model for combat and turret-clearance measurement. +X is forward.
export function coastalVessel({ hull, weapons }: ShipDesignerPreviewConfig) {
  const id = hull.templateId
  const cargo = id === 'hull.enemy.transport'
  const patrol = id === 'hull.enemy.patrol'
  const strikeBoat = id === 'hull.enemy.torpedo-boat' || id === 'hull.enemy.missile-boat'
  if (!strikeBoat && !cargo && !patrol && id !== 'hull.enemy.boat') return

  const size = modelDimensions(id, 'destroyer')
  const l = size.l * MODEL_UNITS_PER_METRE
  const w = size.w * MODEL_UNITS_PER_METRE
  const h = size.h * MODEL_UNITS_PER_METRE
  const ship = new THREE.Group()
  ship.name = strikeBoat ? id : cargo ? '輸送船' : patrol ? '哨戒艇' : '高速ボート'
  let plating = hulls.get(id)
  if (!plating) {
    plating = navalHull(l, w, 0, h)
    hulls.set(id, plating)
  }
  const shell = new THREE.Mesh(plating, cargo ? oxide : MATERIALS.hull)
  shell.name = 'coastal-hull'
  ship.add(shell)
  const ends: Record<number, THREE.Vector3[]> = { 1: [], [-1]: [] }
  const vertices = plating.getAttribute('position')
  for (let i = 0; i < vertices.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(vertices, i)
    if (Math.abs(v.x) > .14 * l) ends[Math.sign(v.x)]!.push(v)
  }
  ship.userData = { waterlineLength: l, waterlineBeam: w, shellScale: [1, 1, 1], shellEnds: ends }

  // Longitudinal fractions of hull length, other dimensions in beams.
  function block(material: THREE.Material, x: number, y: number, length: number, height: number, width: number, z = 0) {
    const mesh = new THREE.Mesh(box, material)
    mesh.position.set(l * x, h + w * y, w * z)
    mesh.scale.set(l * length, w * height, w * width)
    ship.add(mesh)
    return mesh
  }
  const bridge = strikeBoat ? .04 : cargo ? -.295 : patrol ? .035 : -.03
  const rise = id === 'hull.enemy.missile-boat' ? .42 : cargo ? .48 : patrol ? .39 : .18
  block(cargo ? ivory : MATERIALS.metal, bridge, rise / 2, .17, rise, .7)
  block(MATERIALS.glass, bridge, rise + .055, .15, .11, .74)
  block(ivory, bridge, rise + .135, .175, .05, .79)
  block(MATERIALS.dark, bridge - .05, rise + .36, .008, .43, .035)
  block(ivory, bridge - .05, rise + .49, .013, .035, .36)
  if (strikeBoat) {
    if (id === 'hull.enemy.missile-boat') {
      block(MATERIALS.armor, bridge - .05, rise + .58, .024, .15, .51)
    }
  } else if (cargo) {
    for (const x of [-.115, .04, .195]) {
      block(MATERIALS.armor, x, .04, .15, .08, .83)
      for (const side of [-1, 1]) {
        block(side * x > 0 ? canvas : MATERIALS.hull, x, .19, .14, .26, .36, side * .2)
      }
    }
    for (const x of [-.195, .275]) {
      block(canvas, x, .46, .012, .92, .07)
      block(canvas, x, .9, .013, .045, .85)
    }
  } else if (patrol) {
    block(MATERIALS.dark, -.16, .33, .07, .66, .37)
    block(oxide, -.16, .52, .075, .14, .39)
    block(MATERIALS.metal, -.32, .12, .13, .24, .58)
  } else {
    for (const z of [-.22, .22]) block(MATERIALS.dark, -.295, .065, .21, .13, .23, z)
  }
  for (const weapon of weapons) {
    if (weapon.type !== 'gun') {
      addWeapon(ship, weapon, shipFrame(hull))
      continue
    }
    const gun = metricArmament(starterGun.id, 1)!.model
    const x = -weapon.mount.y * MOUNT_LENGTH_SCALE
    gun.position.set(x * l, h + bowSheer(x + .5, h / .44), 0)
    gun.rotation.y = -Math.PI / 2
    // The stock single mount is a 100 mm gun.
    gun.scale.setScalar(patrol || strikeBoat ? .76 : .40)
    gun.name = weapon.name
    gun.userData = { weaponId: weapon.id, weaponType: weapon.type, canTraverse: true,
      designInstanceId: weapon.instanceId, baseRotationY: gun.rotation.y }
    ship.add(gun)
  }
  return ship
}
