import { yamatoBatteries } from '../../src/game/rendering/yamato-aa'
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import destroyer from '../../src/game/rendering/assets/destroyer-kit.json'
import cruiser from '../../src/game/rendering/assets/cruiser-kit.json'
import battleship from '../../src/game/rendering/assets/battleship-kit.json'
import { blenderBattleshipPart, blenderShipPart } from '../../src/game/rendering/blender-battleship'
import { buildShip, designerCameraDistance } from '../../src/game/rendering/three-ship-designer-renderer'
import { createInitialState } from '../../src/game/data/masterdata'
import { combatShipPreviewConfig } from '../../src/game/rendering/combat-ship-config'
import type { ShipEntity } from '../../src/game/simulation/types'
import { historicalProfile } from '../../src/game/rendering/historical-ship-profiles'
import { transformMesh } from '../../src/game/rendering/mesh-deltas'
import { armament, hayate } from '../../src/game/rendering/ship-models'

describe('Blender fleet asset integration', () => {
  it('restores all five models exactly after delta packing and JSON transport', () => {
    for (const model of [destroyer, cruiser, battleship, armament, hayate]) {
      const packed = structuredClone(model)
      transformMesh(packed, 'pack')
      const decoded = JSON.parse(JSON.stringify(packed))
      transformMesh(decoded, 'unpack')
      expect(JSON.stringify(decoded)).toBe(JSON.stringify(model))
    }
  })

  it('mirrors the AA galleries and installs them once on direct-start battleships', () => {
    const ship = createInitialState('battleship').entities.get('ship.player') as ShipEntity
    const model = buildShip(combatShipPreviewConfig(ship))
    for (const section of ['bridge', 'funnel'] as const) {
      const { bounds, root } = yamatoBatteries[section]
      expect(model.getObjectsByProperty('name', root.name)).toHaveLength(1)
      expect(bounds).toHaveLength(section === 'bridge' ? 14 : 18)
      for (let i = 0; i < bounds.length; i += 2) {
        expect(bounds[i]!.min.z).toBeCloseTo(-bounds[i + 1]!.max.z)
        expect(bounds[i]!.max.y).toBeCloseTo(bounds[i + 1]!.max.y)
      }
    }
  })

  for (const [kind, kit] of [['destroyer', destroyer], ['cruiser', cruiser], ['battleship', battleship]] as const) {
    it(`${kind}: actual model matches overall length, beam and keel depth in metres`, () => {
      const entity = createInitialState(kind).entities.get('ship.player') as ShipEntity
      const config = combatShipPreviewConfig(entity)
      const model = buildShip({ ...config, armorBonus: 100 })
      const hull = model.getObjectByName('blender-hull')
      if (!hull) throw new Error('Missing Blender hull')
      const bounds = new THREE.Box3().setFromObject(hull.clone(), true)
      const size = bounds.getSize(new THREE.Vector3())
      expect(size.x / .045).toBeCloseTo(kit.dimensions.length, 2)
      expect(size.z / .045).toBeCloseTo(kit.dimensions.beam, 2)
      expect(-bounds.min.y / .045).toBeCloseTo(kit.dimensions.draft, 2)
      expect(blenderShipPart(kind, 'bridge').userData.hullKind).toBe(kind)
    })
    it(`${kind}: ships evaluated Blender geometry within the per-part polygon budget`, () => {
      expect(kit.generator).toMatch(/^Blender /)
      expect(kit.freeboardRatio).toBe(historicalProfile(kind).freeboard)
      for (const groups of Object.values(kit.parts)) {
        expect(groups.reduce((sum, group) => sum + group.indices.length / 3, 0)).toBeLessThan(30000)
        for (const data of groups) {
          expect(data.positions.length).toBe(data.normals.length)
          expect(data.uv.length).toBe(data.positions.length / 3 * 2)
          expect(data.indices.every(i => i >= 0 && i < data.positions.length / 3)).toBe(true)
          expect(data.positions.every(Number.isFinite)).toBe(true)
          for (let i = 0; i < data.normals.length; i += 3) {
            expect(Math.hypot(...data.normals.slice(i, i + 3))).toBeCloseTo(1, 3)
          }
        }
      }
    })
  }
  it('shares immutable GPU geometry while keeping each instance transform independent', () => {
    const a = blenderBattleshipPart('hull'), b = blenderBattleshipPart('hull', 2)
    expect(a).not.toBe(b)
    expect((a.children[0] as THREE.Mesh).geometry).toBe((b.children[0] as THREE.Mesh).geometry)
    expect(a.scale.x).toBe(1); expect(b.scale.x).toBe(2)
    expect(new THREE.Box3().setFromObject(a).getSize(new THREE.Vector3()).x).toBeCloseTo(battleship.referenceLength, 1)
  })
  it('fits narrow previews and keeps the detailed muzzle at the designed reach', () => {
    expect(designerCameraDistance(10, 1)).toBeGreaterThan(designerCameraDistance(10, 1.6))
    const entity = createInitialState('battleship').entities.get('ship.player') as ShipEntity
    const config = combatShipPreviewConfig(entity)
    config.weapons = [{
      id: 'test', name: 'main', type: 'gun', mount: { x: 0, y: 0 }, barrels: 2, selected: false,
      gunGeometry: { bodyLength: 8, bodyWidth: 6, bodyHeight: 3, barrelRoot: 3,
        barrelLength: 10, barrelRadius: .24, barrelHeight: 2, barrelSpacing: 1 },
    }]
    const ship = buildShip(config)
    const barrel = ship.getObjectByName('gun-barrel-1')
    if (!barrel) throw new Error('Missing designed barrel')
    expect(barrel.getObjectByName('blender-barrel')).toBeDefined()
    const local = barrel.clone()
    const bounds = new THREE.Box3().setFromObject(local, true)
    expect(bounds.min.z).toBeCloseTo(-13 * ship.userData.waterlineLength / 242, 4)
  })
  it('uses class-specific hulls and a common fallback for custom guns without bore data', () => {
    for (const kind of ['destroyer', 'cruiser', 'battleship'] as const) {
      const entity = createInitialState(kind).entities.get('ship.player') as ShipEntity
      const before = JSON.stringify(entity)
      const config = combatShipPreviewConfig(entity)
      config.weapons = [{ id: 'test', name: 'custom-gun', type: 'gun', mount: { x: .35, y: .5 }, rotation: 65, barrels: 2, selected: true }]
      const ship = buildShip(config)
      expect(ship.getObjectByName('blender-hull')?.userData.hullKind).toBe(kind)
      expect(ship.getObjectByName('national-bridge')?.userData.hullKind).toBe(kind)
      const gun = ship.getObjectByName('custom-gun')
      if (!gun) throw new Error('Missing custom gun')
      expect(gun.getObjectByName('blender-turret')?.userData.hullKind).toBe('cruiser')
      expect(gun.getObjectByName('gun-barrel-1')).toBeDefined()
      expect(gun.getObjectByName('gun-barrel-2')).toBeDefined()
      expect(gun.getObjectByName('gun-barrel-3')).toBeUndefined()
      if (kind === 'battleship') {
        expect(gun.getObjectByName('gun-barrel-1')?.userData.assetSource).toBe('Blender')
        const barrelBounds = new THREE.Box3().setFromObject(blenderBattleshipPart('barrel'))
        expect(barrelBounds.min.z).toBeCloseTo(-1.25, 2)
      }
      expect(gun.position.x).toBeLessThan(0); expect(gun.position.z).toBeGreaterThan(0)
      expect(gun.rotation.y).toBeCloseTo(-Math.PI / 2 - 65 * Math.PI / 180)
      expect(JSON.stringify(entity)).toBe(before)
    }
  })
})
