import { Box3, Group } from 'three'
import { expect, it } from 'vitest'
import { drawingFrame } from '../../src/designer/drawing-frame'
import { HLG_PART_BY_ID, componentRect, defaultHLGDesign, designLayoutFromHLG, HLG_PARTS } from '../../src/designer/hlg-system'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { addDesignedStructures } from '../../src/game/rendering/designed-structures'
import { MATERIALS } from '../../src/game/rendering/weapon-model'

it.each(['destroyer', 'cruiser', 'battleship'] as const)(
  'keeps each %s funnel and its exterior pipes inside the selected deck cells', type => {
    const hull = HULL_CATALOG.find(entry => entry.shipType === type)!
    const { model, pitch, across, scale } = drawingFrame(hull)
    const design = defaultHLGDesign(hull)
    const starter = design.components.find(component => component.category === 'funnel')!
    const parts = HLG_PARTS.filter(p => p.category === 'funnel' && p.allowedShipClasses.includes(type))
    expect(parts).toHaveLength(type === 'destroyer' ? 28 : 56)
    for (const part of parts) {
      const component = { ...starter, partId: part.partId }
      const rect = componentRect(component, part)
      const layout = designLayoutFromHLG(hull, { ...design, components: [component] })
      const root = new Group()
      addDesignedStructures(root, layout.structures, model.profile, model.l, model.w, model.h, MATERIALS)
      root.updateMatrixWorld(true)
      // The battleship's AA gallery reserves its own additional deck cells.
      const funnel = root.getObjectByName('national-funnel')!
      const bounds = new Box3().setFromObject(funnel, true)
      const center = funnel.parent!.position
      for (const [axis, span] of [['x', rect.h * pitch / scale], ['z', rect.w * across / scale]] as const) {
        const context = part.partId + ' on ' + axis
        expect(bounds.max[axis] - center[axis], context).toBeLessThanOrEqual(span / 2)
        expect(center[axis] - bounds.min[axis], context).toBeLessThanOrEqual(span / 2)
        expect(bounds.max[axis] - bounds.min[axis], context).toBeGreaterThan(.75 * span)
      }
      expect(bounds.max.y - bounds.min.y).toBeGreaterThan(0)
      expect(funnel.children.length).toBeLessThanOrEqual(5)
    }
  })

it('gives both prototype cruiser funnels a larger deck footprint than the destroyer stack', () => {
  const sizes = (id: string) => {
    const hull = HULL_CATALOG.find(entry => entry.templateId === id)!
    return defaultHLGDesign(hull).components.filter(c => c.category === 'funnel')
      .map(c => HLG_PART_BY_ID[c.partId]!.footprint)
  }
  expect(sizes('hull.destroyer.basic')).toEqual([{ w: 3, h: 3 }])
  expect(sizes('hull.cruiser.player')).toEqual([{ w: 5, h: 7 }, { w: 5, h: 7 }])
})
