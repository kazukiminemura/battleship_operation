import { Box3, Group } from 'three'
import { expect, it } from 'vitest'
import { drawingFrame } from '../../src/designer/drawing-frame'
import { componentRect, defaultHLGDesign, designLayoutFromHLG, HLG_PARTS } from '../../src/designer/hlg-system'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { addDesignedStructures } from '../../src/game/rendering/designed-structures'
import { MATERIALS } from '../../src/game/rendering/weapon-model'

it.each([['dd', 'destroyer'], ['ca', 'cruiser'], ['bb', 'battleship']] as const)(
  'fits the %s bridge and its projecting wings to the selected deck cells in every orientation', (code, type) => {
    const hull = HULL_CATALOG.find(entry => entry.shipType === type)!
    const { model, pitch, across, scale } = drawingFrame(hull)
    const design = defaultHLGDesign(hull)
    const starter = design.components.find(component => component.category === 'bridge')!
    for (const part of HLG_PARTS.filter(p => p.partId.startsWith('part.bridge.' + code))) {
      let height: number | undefined
      for (const rotation of [0, 90, 180, 270] as const) {
        const component = { ...starter, partId: part.partId, rotation }
        const rect = componentRect(component, part)
        const layout = designLayoutFromHLG(hull, { ...design, components: [component] })
        const root = new Group()
        addDesignedStructures(root, layout.structures, model.profile, model.l, model.w, model.h, MATERIALS)
        root.updateMatrixWorld(true)
        // The battleship's independent AA battery has separate clearance boxes.
        const bridge = root.getObjectByName('national-bridge')!
        // Wing fittings share the five palette materials and the raised rim.
        expect(bridge.children.length).toBeLessThanOrEqual(6)
        const bounds = new Box3().setFromObject(bridge, true)
        const center = bridge.parent!.position
        for (const [axis, span] of [['x', rect.h * pitch / scale], ['z', rect.w * across / scale]] as const) {
          const context = part.partId + ' at ' + rotation + ' on ' + axis
          expect(bounds.max[axis] - center[axis], context).toBeLessThanOrEqual(span / 2)
          expect(center[axis] - bounds.min[axis], context).toBeLessThanOrEqual(span / 2)
          expect(bounds.max[axis] - bounds.min[axis], context).toBeGreaterThan(.8 * span)
        }
        height ??= bounds.max.y - bounds.min.y
        expect(bounds.max.y - bounds.min.y).toBeCloseTo(height)
      }
    }
  })
