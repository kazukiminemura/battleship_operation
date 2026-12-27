import { initialProgress, outfitFleet } from '../../src/game/campaign/progress'
import { shipDesignKey } from '../../src/game/rendering/combat-ship-visual'
import { measureTurrets } from '../../src/game/rendering/turret-geometry'
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { createInitialState } from '../../src/game/data/masterdata'
import { createRngStreams } from '../../src/game/simulation/random'
import { fireWeaponAtSlot } from '../../src/game/simulation/weapons'
import { calculateHLGStats, normalizeHLGDesign, defaultHLGDesign, designLayoutFromHLG, hlgDesignToLoadout, hlgGridSpec, HLG_PART_BY_ID, makeComponent, towerMountFromHLG } from '../../src/designer/hlg-system'
import type { ShipEntity } from '../../src/game/simulation/types'
import { buildShip } from '../../src/game/rendering/three-ship-designer-renderer'
import { combatShipPreviewConfig } from '../../src/game/rendering/combat-ship-config'

const hull = HULL_CATALOG.find(h => h.templateId === 'hull.battleship.basic')!
function fixture() {
  const grid = hlgGridSpec(hull)
  const part = (id: string, r: number, rotation: 0 | 90 | 180 = 0) => makeComponent(HLG_PART_BY_ID[id]!, { c: grid.centerC, r }, rotation, 0)
  return { ...defaultHLGDesign(hull), components: [
    part('part.weapon.weapon.gun.406mm.twin', 35),
    { ...part('part.weapon.weapon.gun.406mm.twin', 70, 180), barrels: 3 },
    part('part.bridge.bb', 100, 90),
    part('part.bridge.bb', 150, 180),
    part('part.funnel.large', 120),
    part('part.funnel.large', 170, 90),
    part('part.boiler.heavy', 120),
    part('part.aux.radar', 185),
  ] }
}
function signature(model: THREE.Group) {
  const result: unknown[] = []
  model.traverse(part => {
    if (part.userData['designInstanceId']) result.push({
      id: part.userData['designInstanceId'], position: part.position.toArray(), rotation: part.rotation.toArray(),
      scale: part.scale.toArray(), visible: part.visible, children: part.children.length,
    })
  })
  return result
}

describe('designer to combat appearance', () => {
  it('launches with the displayed defence scheme and ignores end-mounted depth charges for VP', () => {
    const grid = hlgGridSpec(hull)
    const design = defaultHLGDesign(hull)
    design.armorPlan.belt = '43cm'
    const place = (id: string, r: number) => makeComponent(HLG_PART_BY_ID['part.weapon.weapon.' + id]!,
      { c: grid.centerC, r }, 180, 0)
    design.components = [place('gun.406mm.twin', Math.floor(grid.rows / 3))]
    const compact = calculateHLGStats(hull, design)
    const aft = grid.rows - 10
    for (const id of ['torpedo.depth', 'aa.pulse-laser']) {
      const changed = { ...design, components: [...design.components, { ...place(id, aft), weaponSlot: 1 }] }
      const stats = calculateHLGStats(hull, changed)
      const concentrated = id === 'torpedo.depth'
      expect(stats.defenseScheme).toBe(concentrated ? '集中防御' : '完全防御')
      if (concentrated) expect(stats.armorWeight).toBe(compact.armorWeight)
      else expect(stats.armorWeight).toBeGreaterThan(compact.armorWeight)
      const state = createInitialState('battleship', 1, hlgDesignToLoadout(hull, changed), hull.templateId,
        stats.armorDefense, undefined, designLayoutFromHLG(hull, changed))
      const ship = state.entities.get('ship.player') as ShipEntity
      expect(ship.designLayout?.concentratedArmor).toBe(concentrated)
    }
  })

  it('retains seven barrels through save and launch and consumes one round per barrel', () => {
    const base = defaultHLGDesign(hull)
    const gun = base.components.find(c => c.weaponSlot === 0)!
    const design = normalizeHLGDesign(hull, { ...base, components: [{ ...gun, barrels: 7 }] })
    const single = { ...base, components: [{ ...gun, barrels: 1 }] }
    expect(calculateHLGStats(hull, design).totalWeight).toBeGreaterThan(calculateHLGStats(hull, single).totalWeight)
    expect(calculateHLGStats(hull, design).totalFirepower).toBeCloseTo(calculateHLGStats(hull, single).totalFirepower * 7)
    const loadout = hlgDesignToLoadout(hull, design)
    expect(loadout[0]!.mounts![0]!.barrels).toBe(7)
    const state = createInitialState('battleship', 1, loadout, hull.templateId)
    const fired = fireWeaponAtSlot(state, 'ship.player', 0, { x: 5000, y: 8400, z: 0 }, createRngStreams(5).combat)
    expect([...fired.entities.values()].filter(e => e.kind === 'projectile')).toHaveLength(7)
    const player = fired.entities.get('ship.player') as ShipEntity
    expect(player.weapons[0]!.ammo).toBe(loadout[0]!.ammo - 7)
  })

  it('carries every grouped turret and placed structure through launch with matching transforms', () => {
    const design = fixture(), layout = designLayoutFromHLG(hull, design)
    const loadout = hlgDesignToLoadout(hull, design), towerMount = towerMountFromHLG(hull, design)
    expect(loadout).toHaveLength(1)
    expect(loadout[0]!.mounts).toHaveLength(2)
    const state = createInitialState('battleship', 1, loadout, hull.templateId, 25, towerMount, layout)
    const entity = state.entities.get('ship.player') as ShipEntity
    const combat = combatShipPreviewConfig(entity)
    expect(entity.weapons[0]).toMatchObject({ ammo: 180 * 2 * 3, maxAmmo: 180 * 2 * 3 })
    expect(combat.weapons).toHaveLength(2)
    expect(combat.weapons.map(w => w.barrels)).toEqual([2, 3])
    expect(combat.structures).toEqual(layout.structures)
    expect(signature(buildShip(combat))).toEqual(signature(buildShip({ hull, armorBonus: 25, towerMount, ...layout })))
    expect(signature(buildShip(combat))).toHaveLength(design.components.length)
  })

  it('transfers only equipped research to the combat model without changing firing arcs', () => {
    const design = defaultHLGDesign(hull)
    const layout = designLayoutFromHLG(hull, design)
    const state = createInitialState('battleship', 1, hlgDesignToLoadout(hull, design), hull.templateId, 0,
      towerMountFromHLG(hull, design), layout)
    const refits = ['frame-1', 'forward-1', 'aft-1']
    const owned = { ...initialProgress(), equipment: refits }
    const launch = (ids: string[]) => outfitFleet(state, { ...owned, refits: ids }).entities.get('ship.player') as ShipEntity
    const stock = launch([])
    const refitted = launch(refits)
    expect(combatShipPreviewConfig(stock).refits).toBeUndefined()
    expect(combatShipPreviewConfig(refitted).refits).toEqual(refits)
    expect(shipDesignKey(stock)).not.toEqual(shipDesignKey(refitted))
    expect(measureTurrets(refitted)).toEqual(measureTurrets(stock))
    expect(refitted.designLayout).toEqual(stock.designLayout)
  })

  it('does not retain mutable references to the designer after departure', () => {
    const design = fixture(), layout = designLayoutFromHLG(hull, design)
    const state = createInitialState('battleship', 1, hlgDesignToLoadout(hull, design), hull.templateId, 0, undefined, layout)
    const entity = state.entities.get('ship.player') as ShipEntity
    const before = JSON.stringify(entity.designLayout)
    layout.structures[0]!.mount.x = 0.9
    layout.weapons[0]!.rotation = 90
    expect(JSON.stringify(entity.designLayout)).toBe(before)
  })

  it('expands legacy grouped weapons even without a full design snapshot', () => {
    const design = fixture()
    const state = createInitialState('battleship', 1, hlgDesignToLoadout(hull, design), hull.templateId)
    expect(combatShipPreviewConfig(state.entities.get('ship.player') as ShipEntity).weapons).toHaveLength(2)
  })

  it('does not restore automatic bridges or funnels after they are removed from a design', () => {
    const model = buildShip({ hull, armorBonus: 0, towerMount: { x: 0, y: 0 }, weapons: [], structures: [] })
    expect(model.getObjectByName('historical-battleship')).toBeUndefined()
    expect(signature(model)).toEqual([])
  })
})
