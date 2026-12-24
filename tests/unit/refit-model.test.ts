import { Box3, Mesh, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { buildRefitModel } from '../../src/game/rendering/refit-model'
import { shipFrame } from '../../src/game/rendering/weapon-model'
import type { ShipDesignerPreviewConfig } from '../../src/game/rendering/three-ship-designer-renderer'

const config: ShipDesignerPreviewConfig = {
  hull: HULL_CATALOG.find(h => h.shipType === 'destroyer')!,
  weapons: [], armorBonus: 0, towerMount: { x: 0, y: -.15 },
}

it('only equipped visual refits produce geometry, each with its own silhouette', () => {
  for (const refits of [undefined, [], ['support-5', 'escort-1']]) {
    expect(buildRefitModel({ ...config, refits }).children).toHaveLength(0)
  }
  for (const family of ['frame', 'forward', 'aft']) {
    const signatures = new Set<string>()
    for (let i = 1; i <= 5; i++) {
      const model = buildRefitModel({ ...config, refits: [family + '-' + i] })
      const boxes: number[][] = []
      model.updateMatrixWorld(true)
      model.traverse(node => {
        if (node instanceof Mesh) {
          const bounds = new Box3().setFromObject(node)
          boxes.push([...bounds.min.toArray(), ...bounds.max.toArray()])
        }
      })
      expect(boxes.length).toBeGreaterThan(0)
      expect(boxes.flat().every(Number.isFinite)).toBe(true)
      signatures.add(JSON.stringify(boxes))
    }
    expect(signatures.size).toBe(5)
  }
})

it('follows manually moved bridges and adds an aft lookout when there is no rear bridge', () => {
  const part = {
    partId: 'part.bridge.dd.rear.us', category: 'bridge' as const, name: 'aft', instanceId: 'b1',
    mount: { x: .1, y: .5 }, rotation: 90, footprint: { beam: .1, length: .08 }, internal: false,
  }
  const refits = ['aft-1', 'forward-3']
  const model = buildRefitModel({ ...config, refits, structures: [part] })
  const bridge = model.getObjectByName('aft-1')!
  const pos = bridge.getWorldPosition(new Vector3())
  const { l, w } = shipFrame(config.hull)
  expect(pos.x).toBeCloseTo(-.21 * l)
  expect(pos.z).toBeCloseTo(.03 * w)
  expect(bridge.rotation.y).toBeCloseTo(-Math.PI / 2)
  for (const hull of HULL_CATALOG) {
    const scene = buildRefitModel({ ...config, refits, hull, structures: [] })
    expect(scene.getObjectByName('aft-1')!.position.x).toBeLessThan(0)
    expect(scene.getObjectByName('forward-3')!.position.x).toBeGreaterThan(0)
  }
})
