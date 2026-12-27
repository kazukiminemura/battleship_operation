import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { createInitialState } from '../../src/game/data/masterdata'
import { defaultHLGDesign, designLayoutFromHLG } from '../../src/designer/hlg-system'
import { combatShipPreviewConfig } from '../../src/game/rendering/combat-ship-config'
import { buildShip } from '../../src/game/rendering/three-ship-designer-renderer'
import { metricArmament, MODEL_UNITS_PER_METRE } from '../../src/game/rendering/metric-armament'
import type { ShipEntity } from '../../src/game/simulation/types'

describe('Blender armament at hull scale', () => {
  it.each([
    ['100mm.l30', 1, 'destroyer-shield'],
    ['203mm', 2, 'cruiser-armor'],
    ['356mm.l45', 4, 'quad-armor'],
    ['406mm.l45', 3, 'heavy-armor'],
    ['460mm', 3, 'superheavy-armor'],
  ] as const)('builds a closed armour profile for %s', (id, count, name) => {
    const housing = metricArmament('weapon.gun.' + id, count)!.model.getObjectByName('gun-turret-housing')!
    // All fixed details share four finishes, in addition to the armour shell.
    expect(housing.children.length).toBeLessThanOrEqual(5)
    const size = new THREE.Box3().setFromObject(housing, true).getSize(new THREE.Vector3())
    expect(size.toArray().every(value => Number.isFinite(value) && value > 0)).toBe(true)
    const profile = housing.getObjectByName(name) as THREE.Mesh
    const vertices = profile.geometry.getAttribute('position')
    const bounds = new THREE.Box3().setFromObject(profile.clone(), true)
    let front = Infinity
    for (let i = 0; i < vertices.count; i++) {
      if (vertices.getY(i) === bounds.max.y) front = Math.min(front, vertices.getZ(i))
    }
    expect(front).toBeGreaterThan(bounds.min.z)
    expect(front).toBeLessThan(0)
  })

  it('pairs heavy quadruple barrels either side of a wider central gap', () => {
    const { model } = metricArmament('weapon.gun.356mm.l45', 4)!
    const x = (i: number) => model.getObjectByName('gun-barrel-' + i)!.position.x
    expect(x(2) - x(1)).toBeCloseTo(x(4) - x(3))
    expect(x(3) - x(2)).toBeGreaterThan(x(2) - x(1))
  })

  it.each([
    ['weapon.gun.100mm.l70', 7, .1],
    ['weapon.gun.500mm.debug', 22.5, .5],
    ['weapon.gun.127mm.l30', 3.81, .127],
    ['weapon.gun.127mm.twin', 6.483, .127],
    ['weapon.gun.203mm', 10.31, .2032],
    ['weapon.gun.460mm', 21.13, .46],
    ['weapon.secondary.rapid.76mm', .076 * 45, .076],
    ['weapon.secondary.100mm.cl', 4.5, .100],
    ['weapon.secondary.152mm.twin.port', .152 * 55, .152],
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

  it('widens the shield for additional barrels without deforming individual tubes', () => {
    for (const id of ['gun.100mm.l30', 'gun.203mm.l50', 'gun.460mm', 'gun.500mm.debug',
      'secondary.rapid.76mm', 'secondary.100mm.cl', 'secondary.127mm.twin', 'secondary.152mm.twin']) {
      let previous = 0
      let tubeSize: THREE.Vector3 | undefined
      for (let count = 1; count <= (id.startsWith('gun') ? 7 : 4); count++) {
        const { model } = metricArmament('weapon.' + id, count)!
        model.updateMatrixWorld(true)
        const size = (name: string) => new THREE.Box3().setFromObject(model.getObjectByName(name)!, true).getSize(new THREE.Vector3())
        const width = size('gun-turret-housing').x
        expect(width).toBeGreaterThan(previous)
        previous = width
        tubeSize ??= size('gun-barrel-1')
        expect(size('gun-barrel-' + count).distanceTo(tubeSize)).toBeLessThan(1e-6)
      }
    }
  })

  it.each(['gun.127mm.l35', 'gun.railgun', 'gun.laser', 'secondary.research.laser',
    'secondary.rapid.76mm', 'secondary.127mm.twin', 'secondary.152mm.twin', 'aa.machinegun.25mm.2', 'torpedo.560mm.standard'])(
    'keeps the complete %s mesh independent of hull class', id => {
      const surfaces = (kind: 'destroyer' | 'cruiser' | 'battleship') => {
        const config = combatShipPreviewConfig(createInitialState(kind).entities.get('ship.player') as ShipEntity)
        config.weapons = [{ id: 'weapon.' + id, name: id, type: id.split('.')[0] as 'gun' | 'secondary' | 'aa' | 'torpedo',
          mount: { x: 0, y: 0 }, rotation: 0, barrels: 2, selected: false }]
        const mount = buildShip(config).getObjectByName(id)!
        mount.position.set(0, 0, 0)
        mount.updateMatrixWorld(true)
        const meshes: unknown[] = []
        mount.traverse(node => {
          if (node instanceof THREE.Mesh) meshes.push([node.geometry.uuid, node.matrixWorld.elements])
        })
        return meshes
      }
      const first = surfaces('destroyer')
      expect(first.length).toBeGreaterThan(0)
      expect(surfaces('cruiser')).toEqual(first)
      expect(surfaces('battleship')).toEqual(first)
    })

  it.each([['533mm.basic', 90], ['610mm.dd', 90], ['560mm.standard', 0]] as const)(
    'preserves the saved forward orientation of %s', (id, rotation) => {
      const config = combatShipPreviewConfig(createInitialState('destroyer').entities.get('ship.player') as ShipEntity)
      config.weapons = [{ id: 'weapon.torpedo.' + id, name: id, type: 'torpedo',
        mount: { x: 0, y: 0 }, rotation, barrels: 3, selected: false }]
      const tube = buildShip(config).getObjectByName(id)!.getObjectByName('torpedo-tube-2')!
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(tube.getWorldQuaternion(new THREE.Quaternion()))
      expect(forward.x).toBeCloseTo(1)
    })

  it.each(['destroyer','cruiser','battleship'] as const)('%s uses matching mounts in dock and direct battle', kind => {
    const player = createInitialState(kind).entities.get('ship.player') as ShipEntity
    const config = combatShipPreviewConfig(player)
    const layout = designLayoutFromHLG(config.hull, defaultHLGDesign(config.hull))
    for (const input of [config, { ...config, ...layout }]) {
      const model = buildShip(input)
      for (const weapon of input.weapons) {
        if (!['gun','secondary','torpedo','aa'].includes(weapon.type)) continue
        const mount = model.children.find(p => p.userData.designInstanceId === weapon.instanceId)
        if (weapon.id === 'weapon.torpedo.depth' || weapon.id === 'weapon.torpedo.asw.depth') {
          const aft = weapon.id === 'weapon.torpedo.depth'
          const rack = mount?.getObjectByName(aft ? 'depth-charge-rack' : 'depth-rocket-launcher')
          expect(rack?.scale.toArray()).toEqual(Array(3).fill(MODEL_UNITS_PER_METRE))
          expect(Math.sign(mount!.position.x)).toBe(aft ? -1 : 1)
          continue
        }
        const equipment = mount?.children.find(p => p.name.startsWith('blender-') || p.name.startsWith('aa-'))
        if (!equipment || !mount) throw new Error(weapon.id)
        expect(equipment.scale.toArray()).toEqual(Array(3).fill(MODEL_UNITS_PER_METRE))
        const tubes = equipment.children.filter(p => /^(torpedo-tube|gun-barrel)-/.test(p.name))
        expect(tubes).toHaveLength(weapon.barrels ?? 0)
        if (weapon.type === 'torpedo') {
          const size = new THREE.Box3().setFromObject(mount.clone(), true).getSize(new THREE.Vector3())
          // The cruiser's 61 cm banks point outboard, the destroyer's 53.3 cm tubes fore and aft.
          if (kind === 'cruiser') expect(size.z / MODEL_UNITS_PER_METRE).toBeCloseTo(9.6, 3)
          else expect(size.x / MODEL_UNITS_PER_METRE).toBeCloseTo(9.6 * .533 / .61, 3)
        }
      }
    }
  })
})
