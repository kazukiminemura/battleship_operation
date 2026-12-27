import { expect, it } from 'vitest'
import { Box3, Vector3 } from 'three'
import { drawingFrame, DRAWING_LENGTH, hullDrawing } from '../../src/designer/drawing-frame'
import { PROTOTYPE_HULLS } from '../../src/game/data/default-armament'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { createInitialState } from '../../src/game/data/masterdata'
import {
  MODEL_UNITS_PER_METRE, SHIP_DIMS, hullMetres, weaponMountDimensions, worldUnitsPerMetre,
} from '../../src/game/data/ship-dimensions'
import { combatShipPreviewConfig } from '../../src/game/rendering/combat-ship-config'
import { buildShip } from '../../src/game/rendering/three-ship-designer-renderer'
import { shipContactDimensions } from '../../src/game/simulation/ship-contact'
import type { ShipEntity } from '../../src/game/simulation/types'

it.each(['destroyer', 'cruiser', 'battleship'] as const)('grows both dimensions of the %s in the dock and combat', type => {
  const hulls = HULL_CATALOG.filter(h => h.shipType === type && h.templateId !== 'hull.bb.yukimura')
  // The light prototype was appended to preserve the legacy cruiser order.
  hulls.sort((a, b) => hullMetres(a.templateId, type).length - hullMetres(b.templateId, type).length)
  let previous = { length: 0, beam: 0 }
  const outlines = new Set<string>()
  for (const hull of hulls) {
    const size = hullMetres(hull.templateId, type)
    expect(size.length).toBeGreaterThan(previous.length)
    expect(size.beam).toBeGreaterThan(previous.beam)
    const frame = drawingFrame(hull)
    expect(DRAWING_LENGTH / frame.metre).toBeCloseTo(size.length)
    expect(frame.beam / frame.metre).toBeCloseTo(size.beam)
    outlines.add(hullDrawing(frame).plan)
    const ship = createInitialState(type, 1, undefined, hull.templateId).entities.get('ship.player') as ShipEntity
    const model = buildShip(combatShipPreviewConfig(ship))
    const shell = model.getObjectByName('blender-hull')!
    const bounds = new Box3().setFromObject(shell.clone(), true)
    const extents = bounds.getSize(new Vector3())
    expect(extents.x / MODEL_UNITS_PER_METRE).toBeCloseTo(size.length, 2)
    expect(extents.z / MODEL_UNITS_PER_METRE).toBeCloseTo(size.beam, 2)
    expect(-bounds.min.y / MODEL_UNITS_PER_METRE).toBeCloseTo(size.draft, 1)
    const contact = shipContactDimensions(ship)
    const mount = weaponMountDimensions(ship.templateId)
    expect(contact.length).toBeCloseTo(size.length * worldUnitsPerMetre(type))
    expect(contact.beam).toBeCloseTo(size.beam * worldUnitsPerMetre(type))
    // The three original hulls retain their legacy weapon origins.
    if (hull.templateId === PROTOTYPE_HULLS[type]) {
      expect(mount).toEqual(SHIP_DIMS[hull.templateId])
    } else {
      expect(mount.l).toBeCloseTo(contact.length)
      expect(mount.w).toBeCloseTo(contact.beam)
    }
    previous = size
  }
  expect(outlines.size).toBe(hulls.length)
})
