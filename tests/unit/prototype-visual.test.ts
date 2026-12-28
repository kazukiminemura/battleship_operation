import type { Group } from 'three'
import { expect, it } from 'vitest'
import { defaultHLGDesign, designLayoutFromHLG, hlgDesignToLoadout, towerMountFromHLG } from '../../src/designer/hlg-system'
import { hullById } from '../../src/game/data/hull-catalog'
import { createInitialState } from '../../src/game/data/masterdata'
import { combatShipPreviewConfig } from '../../src/game/rendering/combat-ship-config'
import { buildShip } from '../../src/game/rendering/three-ship-designer-renderer'

function equipment(model: Group) {
  return model.children.filter(p => p.visible && (p.userData.weaponId || p.userData.partId))
    .map(p => [p.userData.weaponId ?? p.userData.partId, ...p.position.toArray(), p.rotation.y])
}

it.each([
  ['hull.dd.elite', 'hull.destroyer.basic', 'foredeck-breakwater'],
  ['hull.ca.elite', 'hull.cruiser.player', 'foredeck-breakwater'],
  ['hull.bb.fast', 'hull.battleship.basic', 'foredeck-breakwater'],
  ['hull.national.jp.dd.1', 'hull.destroyer.basic', 'boat-deck'],
  ['hull.national.jp.ca.1', 'hull.cruiser.light', 'recognition-band'],
  ['hull.national.us.ca.7', 'hull.cruiser.player', 'boat-deck'],
  ['hull.national.de.bb.1', 'hull.battleship.basic', 'foredeck-breakwater'],
  ['hull.national.uk.cv.1', 'hull.cruiser.player', 'flight-deck'],
  ['hull.national.jp.bbv.1', 'hull.battleship.basic', 'landing-guide'],
  ['hull.national.jp.ss.1', 'hull.cruiser.player', 'periscope'],
  ['hull.national.jp.bb.drill', 'hull.battleship.basic', 'drill'],
] as const)('%s keeps the prototype batteries and its own hull in dock and battle', (id, base, fitting) => {
  const hull = hullById.get(id)!
  const prototype = hullById.get(base)!
  const standard = designLayoutFromHLG(prototype, defaultHLGDesign(prototype))
  const design = defaultHLGDesign(hull)
  const layout = designLayoutFromHLG(hull, design)
  const towerMount = towerMountFromHLG(hull, design)
  const dock = buildShip({ hull, ...layout, towerMount, armorBonus: 0 })
  const state = createInitialState(hull.shipType, 1, hlgDesignToLoadout(hull, design), id, 0, towerMount, layout)
  const player = state.entities.get('ship.player')
  if (player?.kind !== 'ship') throw new Error('Missing player')
  const combat = buildShip(combatShipPreviewConfig(player))
  const batteries = (snapshot: typeof layout) => snapshot.weapons.map(w => [w.id, w.barrels]).sort()
  expect(batteries(layout)).toEqual(batteries(standard))
  expect(dock.children.filter(c => c.userData.weaponId).map(c => c.userData.weaponId).sort())
    .toEqual(standard.weapons.map(w => w.id).sort())
  for (const part of standard.structures.filter(s => !s.internal)) {
    expect(dock.children.some(c => c.visible && c.userData.partId === part.partId)).toBe(true)
  }
  expect(equipment(combat)).toEqual(equipment(dock))
  expect(dock.getObjectByName(fitting)).toBeDefined()
  expect(combat.getObjectByName(fitting)).toBeDefined()
  const direct = (templateId: string) => {
    const entity = createInitialState(hull.shipType, 1, undefined, templateId).entities.get('ship.player')
    if (entity?.kind !== 'ship') throw new Error('Missing player')
    return combatShipPreviewConfig(entity)
  }
  expect(equipment(buildShip(direct(id)))).toEqual(equipment(dock))
})

it('respects removed equipment on a refitted national hull', () => {
  const hull = hullById.get('hull.national.jp.dd.1')!
  const design = defaultHLGDesign(hull)
  const layout = designLayoutFromHLG(hull, design)
  const model = buildShip({ hull, weapons: [], structures: [], towerMount: towerMountFromHLG(hull, design), armorBonus: 0 })
  expect(layout.weapons.length).toBeGreaterThan(0)
  expect(equipment(model)).toEqual([])
  expect(model.getObjectByName('boat-deck')).toBeUndefined()
})
