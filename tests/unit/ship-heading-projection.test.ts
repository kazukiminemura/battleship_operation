import { projectBow } from '../../src/game/rendering/bow-profile'
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { setShipScreenPose, setShipWorldPose } from '../../src/game/rendering/ship-projection'
import { projectShipWaterline } from '../../src/game/rendering/ship-waterline'
import type { ShipEntity } from '../../src/game/simulation/types'
import { createInitialState } from '../../src/game/data/masterdata'
import { createShipVisual } from '../../src/game/rendering/combat-ship-visual'
import { shipContactDimensions } from '../../src/game/simulation/ship-contact'

describe('ship heading in the battlefield', () => {
  it('turns the same waterline outline with the hull and recomputes it for flooding', () => {
    const ship = createInitialState('battleship').entities.get('ship.player') as ShipEntity
    const { group, model } = createShipVisual(ship, 1)
    setShipWorldPose(group, { ...ship, angle: 0 })
    const forward = projectBow(model, 1)!
    setShipWorldPose(group, { ...ship, angle: .73 })
    const turning = projectBow(model, 1)!
    expect(turning.sides).toBe(forward.sides)
    expect(turning.angle).not.toBe(forward.angle)
    setShipWorldPose(group, { ...ship, angle: .73, damageControl: { ...ship.damageControl!, flood: 1 } })
    expect(projectBow(model, 1)!.sides).not.toBe(turning.sides)
  })

  it.each(['destroyer', 'cruiser', 'battleship'] as const)('%s foam starts at the projected Blender stem', kind => {
    const ship = createInitialState(kind).entities.get('ship.player') as ShipEntity
    const visual = createShipVisual(ship, 1)
    const hull = visual.model.getObjectByName('blender-hull')!
    for (const zoom of [.45, 1.35]) {
      visual.model.scale.setScalar(zoom)
      for (const angle of [0, .8, 2.4, 4.6]) {
        setShipScreenPose(visual.group, { pos: ship.pos, angle }, (x, y) => [x - y, .6 * (x + y)], 1, 800, 600)
        const profile = projectBow(visual.model, 1)!
        const tip = visual.model.localToWorld(new THREE.Vector3(visual.model.userData.waterlineLength / 2, 0, 0))
        const aft = new THREE.Vector3(Math.cos(profile.angle), -Math.sin(profile.angle), 0)
        let leading = Infinity
        const vertex = new THREE.Vector3()
        // Depending on heading the bulb below the stem can be foremost.
        for (const shell of hull.children) {
          if (!(shell instanceof THREE.Mesh) || !/-(paint|red|dark)$/.test(shell.name)) continue
          const positions = shell.geometry.getAttribute('position')
          shell.updateWorldMatrix(true, false)
          for (let i = 0; i < positions.count; i++) {
            vertex.fromBufferAttribute(positions, i)
            if (shell.name.endsWith('-dark') && vertex.y > 0) continue
            leading = Math.min(leading, vertex.applyMatrix4(shell.matrixWorld).sub(tip).dot(aft))
          }
        }
        for (const edge of profile.sides) {
          expect(edge[0]!.x).toBeCloseTo(leading, 4)
          expect(edge.at(-1)!.x).toBeGreaterThan(profile.length * .27)
        }
        expect(projectBow(visual.model, 1)).toBe(profile)
      }
    }
  })

  it.each(['destroyer', 'cruiser', 'battleship'] as const)('%s keeps the actual model, stern and contact footprint aligned through turns and zoom', kind => {
    const ship = createInitialState(kind).entities.get('ship.player') as ShipEntity
    const before = JSON.stringify(ship)
    const camera = new THREE.OrthographicCamera(-400, 400, 300, -300, -1000, 1000)
    camera.position.z = 500
    camera.lookAt(0, 0, 0)
    const dimensions = shipContactDimensions(ship)
    for (const scale of [.65, 1.35, 2.4]) {
      const visual = createShipVisual(ship, scale)
      for (const tilt of [.3, .8]) {
        const w2s = (x: number, y: number): [number, number] => [400 + (x - y) * scale, 300 + (x + y) * scale * tilt]
        for (let i = 0; i < 16; i++) {
          const angle = i * Math.PI / 8
          const pose = { pos: ship.pos, angle }
          setShipScreenPose(visual.group, pose, w2s, scale, 800, 600)
          const bow = projectShipWaterline(visual.model, camera, 800, 600, .5)
          const stern = projectShipWaterline(visual.model, camera, 800, 600, -.5)
          const head = w2s(ship.pos.x + dimensions.length / 2 * Math.cos(angle), ship.pos.y + dimensions.length / 2 * Math.sin(angle))
          const tail = w2s(ship.pos.x - dimensions.length / 2 * Math.cos(angle), ship.pos.y - dimensions.length / 2 * Math.sin(angle))
          for (const axis of [0, 1] as const) {
            expect(bow[axis]).toBeCloseTo(head[axis], 6)
            expect(stern[axis]).toBeCloseTo(tail[axis], 6)
          }
        }
      }
    }
    expect(JSON.stringify(ship)).toBe(before)
  })

  it.each(Array.from({ length: 16 }, (_, i) => i * Math.PI / 8))('points the bow along forward motion at %f radians', angle => {
    const scale = 1.35
    const tiltFactor = Math.sin(.6)
    const w2s = (x: number, y: number): [number, number] => [400 + (x - y) * scale, 300 + (x + y) * scale * tiltFactor]
    const group = new THREE.Group()
    const model = new THREE.Group()
    model.userData.waterlineLength = 10
    model.userData.waterlineBeam = 2
    model.rotation.x = Math.PI / 2
    model.scale.setScalar(scale)
    group.add(model)
    const ship = { angle, pos: { x: 40, y: 60, z: 0 } } as ShipEntity
    setShipScreenPose(group, ship, w2s, scale, 800, 600)
    const camera = new THREE.OrthographicCamera(-400, 400, 300, -300, -1000, 1000)
    camera.position.z = 500
    camera.lookAt(0, 0, 0)
    const bow = projectShipWaterline(model, camera, 800, 600, .5)
    const stern = projectShipWaterline(model, camera, 800, 600, -.5)
    const origin = w2s(ship.pos.x, ship.pos.y)
    const forward = w2s(ship.pos.x + 10 * Math.cos(angle), ship.pos.y + 10 * Math.sin(angle))
    expect(bow[0] - stern[0]).toBeCloseTo(forward[0] - origin[0], 8)
    expect(bow[1] - stern[1]).toBeCloseTo(forward[1] - origin[1], 8)
  })
})
