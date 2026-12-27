import * as THREE from 'three'
import { expect, it } from 'vitest'
import { MODEL_UNITS_PER_METRE } from '../../src/game/data/ship-dimensions'
import { aaMount } from '../../src/game/rendering/aa-mount'

function muzzleDiameter(barrel: THREE.Object3D) {
  const rim: THREE.Vector3[] = []
  const z = new THREE.Box3().setFromObject(barrel, true).min.z
  barrel.traverse(obj => {
    if (!(obj instanceof THREE.Mesh)) return
    const vertices = obj.geometry.getAttribute('position')
    for (let i = 0; i < vertices.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(vertices, i).applyMatrix4(obj.matrixWorld)
      if (Math.abs(v.z - z) < 1e-6) rim.push(v)
    }
  })
  const center = new THREE.Box3().setFromPoints(rim).getCenter(new THREE.Vector3())
  return Math.min(...rim.map(v => v.distanceTo(center))) * 2000 / MODEL_UNITS_PER_METRE
}

it.each([
  ['weapon.aa.20mm.dd', 20, 'aa-drum'],
  ['weapon.aa.machinegun.25mm.3', 25, 'aa-magazine'],
  ['weapon.aa.yamato.25mm', 25, 'aa-magazine'],
  ['weapon.secondary.pulse.30mm', 30, 'aa-magazine'],
  ['weapon.aa.cruiser', 40, 'aa-clip'],
  ['weapon.aa.heavy', 57, 'aa-clip'],
] as const)('%s keeps its bore as the carriage widens', (id, bore, feed) => {
  let previous = 0
  for (let n = 1; n <= 4; n++) {
    const { model } = aaMount(id, n)!
    model.updateMatrixWorld(true)
    const battery = model.getObjectByName(feed)!
    const guns = battery.children.filter(c => c.name.startsWith('gun-barrel-'))
    expect(guns).toHaveLength(n)
    expect(guns.reduce((sum, gun) => sum + gun.position.x, 0)).toBeCloseTo(0)
    for (const gun of guns) expect(muzzleDiameter(gun)).toBeCloseTo(bore, 2)
    const housing = battery.getObjectByName('gun-turret-housing')!
    expect(housing.children.length).toBeLessThanOrEqual(3)
    const width = new THREE.Box3().setFromObject(housing, true).getSize(new THREE.Vector3()).x
    expect(width).toBeGreaterThan(previous)
    previous = width
  }
})

it('leaves unrelated armament to its own renderer', () => {
  for (const id of ['weapon.aa.sam.cl', 'weapon.aa.pulse-laser.ii', 'weapon.aa.ciws.bb', 'weapon.secondary.127mm.twin']) {
    expect(aaMount(id, 2)).toBeUndefined()
  }
})
