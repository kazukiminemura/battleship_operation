import { describe, expect, it } from 'vitest'
import { Box3 } from 'three'
import { drawingFrame, partDrawing } from '../../src/designer/drawing-frame'
import { HLG_PART_BY_ID, makeComponent, designLayoutFromHLG, blankDesign, hlgDesignToLoadout } from '../../src/designer/hlg-system'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { starterGunPart } from '../../src/game/data/weapon-catalog'
import { createInitialState } from '../../src/game/data/masterdata'
import { combatShipPreviewConfig } from '../../src/game/rendering/combat-ship-config'
import { buildShip } from '../../src/game/rendering/three-ship-designer-renderer'
import type { ShipEntity } from '../../src/game/simulation/types'

const hull = HULL_CATALOG.find(h => h.templateId === 'hull.battleship.basic')!
const frame = drawingFrame(hull)

describe('main gun rendering', () => {
  it.each([starterGunPart, 'part.weapon.weapon.gun.460mm', 'part.weapon.weapon.gun.406mm.twin'])(
    'draws one through seven separate barrels for %s in plan and battle', partId => {
      const part = HLG_PART_BY_ID[partId]!
      const mount = makeComponent(part, { c: frame.spec.centerC, r: 55 }, 0, 0)
      for (let barrels = 1; barrels <= 7; barrels++) {
        const component = { ...mount, barrels }
        const design = { ...blankDesign(hull), components: [component] }
        const layout = designLayoutFromHLG(hull, design)
        const state = createInitialState('battleship', 1, hlgDesignToLoadout(hull, design), hull.templateId, 0, undefined, layout)
        const ship = buildShip(combatShipPreviewConfig(state.entities.get('ship.player') as ShipEntity))
        const turret = ship.getObjectByName(layout.weapons[0]!.name)!.clone()
        turret.position.set(0, 0, 0)
        turret.updateMatrixWorld(true)
        const housing = new Box3().setFromObject(turret.getObjectByName('gun-turret-housing')!, true)
        const tubes = Array.from({ length: barrels }, (_, i) =>
          new Box3().setFromObject(turret.getObjectByName('gun-barrel-' + (i + 1))!, true))
        expect(turret.getObjectByName('gun-barrel-' + (barrels + 1))?.name).toBeUndefined()
        if (barrels > 4) {
          expect(tubes[0]!.min.z).toBeGreaterThan(housing.min.z)
          expect(tubes.at(-1)!.max.z).toBeLessThan(housing.max.z)
          for (let i = 1; i < barrels; i++) expect(tubes[i]!.min.z).toBeGreaterThan(tubes[i - 1]!.max.z)
        }
        // The plan is centred on the mount and rounded to quarter-pixel coordinates.
        const { plan } = partDrawing(frame, component, part)
        const vertices = [...plan.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map(m => ({ x: Number(m[1]), y: Number(m[2]) }))
        for (const tube of tubes) {
          const tip = tube.max.x * frame.scale
          expect(vertices.some(v => Math.abs(v.x - tip) <= .13 &&
            v.y >= tube.min.z * frame.scale - .13 && v.y <= tube.max.z * frame.scale + .13)).toBe(true)
        }
      }
    })
})
