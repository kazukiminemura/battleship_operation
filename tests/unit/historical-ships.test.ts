import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { createInitialState } from '../../src/game/data/masterdata'
import type { ShipEntity } from '../../src/game/simulation/types'
import { combatShipPreviewConfig } from '../../src/game/rendering/combat-ship-config'
import { buildShip, designerCameraDistance } from '../../src/game/rendering/three-ship-designer-renderer'
import { visualScaleForShip } from '../../src/game/data/ship-dimensions'
import { historicalProfile } from '../../src/game/rendering/historical-ship-profiles'
import { bowSheer, navalHull } from '../../src/game/rendering/naval-geometry'

describe('historical fleet appearance', () => {
  it('uses close hero framing while keeping every combat ship clearly visible', () => {
    expect(designerCameraDistance(10)).toBe(9)
    expect(visualScaleForShip('destroyer')).toBeGreaterThanOrEqual(2.7)
    expect(visualScaleForShip('cruiser')).toBeGreaterThanOrEqual(2.6)
    expect(visualScaleForShip('battleship')).toBeGreaterThanOrEqual(2.7)
    expect(visualScaleForShip('boss')).toBeGreaterThanOrEqual(2.4)
  })
  for (const kind of ['destroyer', 'cruiser', 'battleship'] as const) {
    it(`${kind}: preserves live weapons and produces its own bridge and funnel layout`, () => {
      const entity = createInitialState(kind).entities.get('ship.player') as ShipEntity
      const before = JSON.stringify(entity)
      const config = combatShipPreviewConfig(entity)
      const model = buildShip(config)
      expect(model.getObjectByName(`${kind}-bridge`)).toBeDefined()
      const funnels: THREE.Object3D[] = [], weapons: THREE.Object3D[] = []
      model.traverse(part => {
        if (part.name.startsWith('funnel-')) funnels.push(part)
        if (part.userData['weaponId']) weapons.push(part)
      })
      expect(funnels).toHaveLength(kind === 'battleship' ? 1 : 2)
      expect(weapons.map(m => m.userData['weaponId'])).toEqual(entity.weapons.flatMap(m => (m.mounts?.length ? m.mounts : [m]).map(() => m.id)))
      if (kind === 'cruiser') {
        const forward = weapons.filter(m => m.userData.weaponId === 'weapon.gun.203mm.l50' && m.position.x > 0)
        const bearings = forward.sort((a, b) => b.position.x - a.position.x)
          .map(m => Math.sign(new THREE.Vector3(0, 0, -1).applyQuaternion(m.quaternion).x))
        expect(bearings).toEqual([1, 1, 1])
      }
      expect(JSON.stringify(entity)).toBe(before)
      for (const part of weapons) expect(Number.isFinite(part.position.y)).toBe(true)
    })
  }

  it('keeps moved weapons and bridges at the requested normalized deck positions', () => {
    const entity = createInitialState('battleship').entities.get('ship.player') as ShipEntity
    const config = combatShipPreviewConfig(entity)
    config.towerMount = { x: 0.2, y: 0.2 }
    config.weapons = [{ id: 'custom', name: 'custom', type: 'gun', mount: { x: 0.4, y: 0.6 }, selected: false }]
    const model = buildShip(config)
    const gun = model.getObjectByName('custom')!
    const bridge = model.getObjectByName('battleship-bridge')!
    expect(gun.position.x).toBeLessThan(0)
    expect(gun.position.z).toBeGreaterThan(0)
    expect(bridge.position.x).toBeLessThan(0)
    expect(bridge.position.z).toBeGreaterThan(0)
  })

  it('distinguishes slender destroyers from broad battleships and scales main guns', () => {
    const dd = historicalProfile('destroyer'), ca = historicalProfile('cruiser'), bb = historicalProfile('battleship')
    expect(dd.lengthToBeam).toBeGreaterThan(ca.lengthToBeam)
    expect(ca.lengthToBeam).toBeGreaterThan(bb.lengthToBeam)
    expect(dd.gunScale).toBeLessThan(ca.gunScale)
    expect(ca.gunScale).toBeLessThan(bb.gunScale)
    expect(dd.timberDeck).toBe(false)
    expect(bb.timberDeck).toBe(true)
  })

  it('raises the bow deck continuously with upward-facing triangles', () => {
    const geometry = navalHull(10, 1, 0.44)
    const positions = geometry.getAttribute('position')
    const indices = geometry.getIndex()!
    const triangle = new THREE.Triangle()
    let deckFaces = 0
    for (let i = 0; i < indices.count; i += 3) {
      triangle.setFromAttributeAndIndices(positions, indices.getX(i), indices.getX(i + 1), indices.getX(i + 2))
      const corners = [triangle.a, triangle.b, triangle.c]
      if (corners.some(v => v.y < Math.fround(0.44))) continue
      for (const v of corners) expect(v.y).toBeCloseTo(0.44 + bowSheer(v.x / 10 + 0.5, 1))
      // Vertex normals also include adjacent hull sides. Check the deck face itself.
      expect(triangle.getNormal(new THREE.Vector3()).y).toBeGreaterThanOrEqual(0)
      deckFaces++
    }
    expect(deckFaces).toBe(64 * 2)
    expect(bowSheer(0.95, 1)).toBeGreaterThan(bowSheer(0.3, 1))
  })
})
