import * as THREE from 'three'
import type { ShipEntity } from '../simulation/types'

// Local axes match buildShip: +X bow, +Y up, Z across the beam.
// Keep the weapon mounts on the original centreline so traversal remains live.
const metal = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: .68 })
const steel = metal(0x435667), deck = metal(0x263748), paint = metal(0xf5ce75)
const windows = new THREE.MeshBasicMaterial({ color: 0xff8a42 })
const block = new THREE.BoxGeometry()

export function fitSuperstructure(ship: THREE.Group, name: NonNullable<ShipEntity['superweapon']>) {
  const length = Number(ship.userData.waterlineLength)
  const beam = Number(ship.userData.waterlineBeam)
  const shell = ship.children[0]!
  const works = new THREE.Group()
  works.name = name
  ship.add(works)
  function box(x: number, y: number, z: number, l: number, h: number, w: number, material: THREE.Material) {
    const mesh = new THREE.Mesh(block, material)
    mesh.position.set(x * length, y * beam, z * beam)
    mesh.scale.set(l * length, h * beam, w * beam)
    works.add(mesh)
    return mesh
  }
  if (name === '疾風') {
    shell.scale.z *= .45
    shell.position.z = -.31 * beam
    const twin = shell.clone()
    twin.position.z = -shell.position.z
    works.add(twin)
    box(0, .11, 0, .64, .10, .78, steel)
    for (const side of [-1, 1]) {
      box(.29, .17, side * .31, .19, .025, .065, paint)
      for (const x of [-.32, -.25]) box(x, .26, side * .31, .044, .25, .105, deck).rotation.z = .35
    }
  } else if (name === '天蓋') {
    // Offset landing strip with a clear central gunnery lane.
    box(-.045, .245, -.36, .82, .17, .48, steel)
    box(-.045, .35, -.36, .88, .045, .53, deck)
    for (const edge of [-.59, -.13]) box(-.045, .378, edge, .86, .01, .02, paint)
    for (let i = 0; i < 10; i++) box(-.43 + i * .086, .38, -.36, .047, .01, .019, paint)
    for (let i = 0; i < 4; i++) box(-.43 + i * .025, .381, -.36, .008, .01, .32, paint)
    box(.055, .43, .29, .16, .52, .22, steel)
    box(.055, .68, .29, .17, .04, .23, windows)
  } else {
    for (const side of [-1, 1]) {
      box(0, .14, side * .41, .70, .28, .25, steel)
      for (let i = 0; i < 7; i++) {
        const x = -.285 + i * .095
        const h = .2 + (i % 3) * .12
        box(x, .28 + h / 2, side * .41, .065, h, .20, deck)
        box(x, .24 + h, side * .41, .067, .035, .21, windows)
      }
    }
    for (let i = 0; i < 5; i++) {
      box(.055, .45 + i * .18, 0, .18 - i * .024, .18, .48 - i * .07, steel)
      box(.055, .54 + i * .18, 0, .21 - i * .024, .045, .58 - i * .07, paint)
    }
  }
}
