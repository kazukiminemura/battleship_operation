import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { createInitialState } from '../../src/game/data/masterdata'
import { defaultHLGDesign, designLayoutFromHLG } from '../../src/designer/hlg-system'
import { combatShipPreviewConfig } from '../../src/game/rendering/combat-ship-config'
import { buildShip } from '../../src/game/rendering/three-ship-designer-renderer'
import { metricArmament, MODEL_UNITS_PER_METRE } from '../../src/game/rendering/metric-armament'
import type { ShipEntity } from '../../src/game/simulation/types'

describe('Blender armament at hull scale', () => {
  it('uses a single three-metre barrel on the starter destroyer', () => {
    const tube = metricArmament('weapon.gun.100mm.l30', 1)!.model.getObjectByName('gun-barrel-1')!
    const bounds = new THREE.Box3().setFromObject(tube.clone(), true)
    expect(bounds.max.z - bounds.min.z).toBeCloseTo(3, 4)
  })

  it.each([
    ['weapon.gun.127mm.l30', 3.81, .127],
    ['weapon.gun.127mm.twin', 6.483, .127],
    ['weapon.gun.203mm', 10.31, .2032],
    ['weapon.gun.460mm', 21.13, .46],
    ['weapon.secondary.127mm.bb', 5.284, .127],
    ['weapon.torpedo.610mm.dd', 9.6, .61],
  ] as const)('%s has a full length tube and an open muzzle', (id, length, bore) => {
    const equipment = metricArmament(id, 3)
    const tube = equipment?.model.getObjectByName(id.includes('torpedo') ? 'torpedo-tube-2' : 'gun-barrel-2')
    if (!tube) throw new Error(id)
    const local = tube.clone()
    const bounds = new THREE.Box3().setFromObject(local, true)
    expect(bounds.max.z - bounds.min.z).toBeCloseTo(length, 4)
    const rim: THREE.Vector3[] = []
    local.traverse(part => {
      if (!(part instanceof THREE.Mesh)) return
      const positions = part.geometry.getAttribute('position')
      for (let i = 0; i < positions.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(part.matrixWorld)
        if (Math.abs(v.z - bounds.min.z) < .0001) rim.push(v)
      }
    })
    const center = new THREE.Box3().setFromPoints(rim).getCenter(new THREE.Vector3())
    expect(2 * Math.min(...rim.map(v => v.distanceTo(center)))).toBeCloseTo(bore, 4)
  })

  it('uses a single three-metre barrel on the starter destroyer', () => {
    const tube = metricArmament('weapon.gun.100mm.l30', 1)!.model.getObjectByName('gun-barrel-1')!
    const bounds = new THREE.Box3().setFromObject(tube.clone(), true)
    expect(bounds.max.z - bounds.min.z).toBeCloseTo(3, 4)
  })

  it.each(['destroyer','cruiser','battleship'] as const)('%s uses matching mounts in dock and direct battle', kind => {
    const player = createInitialState(kind).entities.get('ship.player') as ShipEntity
    const config = combatShipPreviewConfig(player)
    const layout = designLayoutFromHLG(config.hull, defaultHLGDesign(config.hull))
    for (const input of [config, { ...config, ...layout }]) {
      const model = buildShip(input)
      for (const weapon of input.weapons) {
        if (!['gun','secondary','torpedo'].includes(weapon.type)) continue
        const mount = model.children.find(p => p.userData.designInstanceId === weapon.instanceId)
        const equipment = mount?.children.find(p => p.name.startsWith('blender-'))
        if (!equipment || !mount) throw new Error(weapon.id)
        expect(equipment.scale.toArray()).toEqual(Array(3).fill(MODEL_UNITS_PER_METRE))
        const tubes = equipment.children.filter(p => /^(torpedo-tube|gun-barrel)-/.test(p.name))
        expect(tubes).toHaveLength(weapon.barrels ?? 0)
        if (weapon.type === 'torpedo') {
          const size = new THREE.Box3().setFromObject(mount.clone(), true).getSize(new THREE.Vector3())
          expect(size.x / MODEL_UNITS_PER_METRE).toBeCloseTo(9.6 * .533 / .61, 3)
        }
      }
    }
  })
})
