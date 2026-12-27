import { Box3, LineSegments, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { designToLoadout } from '../../src/designer/data'
import { defaultHLGDesign, designLayoutFromHLG } from '../../src/designer/hlg-system'
import { prototypeHull } from '../../src/game/campaign/hull-research'
import { bridgeShape } from '../../src/game/data/bridge-shape'
import { createInitialState } from '../../src/game/data/masterdata'
import { combatShipPreviewConfig } from '../../src/game/rendering/combat-ship-config'
import { buildShip } from '../../src/game/rendering/three-ship-designer-renderer'
import { shipFrame } from '../../src/game/rendering/weapon-model'
import { signalRigging } from '../../src/game/rendering/yamato-deck'
import type { ShipEntity } from '../../src/game/simulation/types'

it.each(['destroyer', 'cruiser', 'battleship'] as const)('rigs one set of aerials on the designed %s in port and in battle', type => {
  const hull = prototypeHull(type)
  const design = defaultHLGDesign(hull)
  const layout = designLayoutFromHLG(hull, design)
  const config = { hull, ...layout, towerMount: { x: 0, y: 0 }, armorBonus: 0 }
  const state = createInitialState(type, 1, designToLoadout(design, hull), hull.templateId, 0, config.towerMount, layout)
  const player = state.entities.get('ship.player') as ShipEntity
  function positions(model: ReturnType<typeof buildShip>) {
    const lines = model.getObjectsByProperty('name', 'signal-rigging')
    expect(lines).toHaveLength(1)
    const vertices = (lines[0] as LineSegments).geometry.getAttribute('position')
    const xs = Array.from(vertices.array).filter((_, i) => i % 3 === 0)
    expect(Math.min(...xs)).toBeLessThan(-.45 * model.userData.waterlineLength)
    expect(Math.max(...xs)).toBeGreaterThan(.45 * model.userData.waterlineLength)
    return vertices.array
  }
  expect(positions(buildShip(combatShipPreviewConfig(player)))).toEqual(positions(buildShip(config)))
  expect(buildShip({ ...config, structures: layout.structures.filter(s => s.category !== 'bridge') })
    .getObjectByName('signal-rigging')).toBeUndefined()
})

it('keeps the prototype AA mounts without treating the funnel as a second mast', () => {
  const hull = prototypeHull('battleship')
  const { structures } = designLayoutFromHLG(hull, defaultHLGDesign(hull))
  const config = { hull, structures, towerMount: { x: 0, y: 0 }, armorBonus: 0, weapons: [] }
  const model = buildShip(config)
  const funnel = model.getObjectByName('yamato-funnel-fittings')!
  expect(funnel.getObjectsByProperty('name', 'aa-yaw')).toHaveLength(18)
  expect(model.getObjectsByProperty('name', 'aa-yaw')).toHaveLength(32)
  // The gallery stops at lookout height. The former tripod rose to 1.52.
  const fittings = funnel.clone()
  fittings.scale.setScalar(1)
  expect(new Box3().setFromObject(fittings, true).max.y).toBeLessThan(1.2)
  // One mast only, so there are no outboard yard-to-yard wires.
  const wire = signalRigging(shipFrame(hull), structures).geometry.getAttribute('position')
  for (let i = 0; i < wire.count; i++) expect(wire.getZ(i)).toBeCloseTo(0)
  const ordinary = structures.map(part => ({ ...part, factoryGallery: false }))
  const replacement = buildShip({ ...config, structures: ordinary })
  expect(replacement.getObjectsByProperty('name', 'aa-yaw')).toHaveLength(0)
  expect(replacement.getObjectByName('yamato-funnel-fittings')).toBeUndefined()
  expect(replacement.getObjectByName('yamato-bridge-fittings')).toBeUndefined()
})

it('joins rotated mastheads independently of placement order and avoids a tall funnel', () => {
  const hull = prototypeHull('cruiser')
  const frame = shipFrame(hull)
  const { structures } = designLayoutFromHLG(hull, defaultHLGDesign(hull))
  const bridge = structures.find(s => s.category === 'bridge')!
  const fore = { ...bridge, mount: { x: 0, y: -.45 } }
  const aft = { ...bridge, partId: 'part.bridge.ca.rear.jp', rotation: 90, mount: { x: .1, y: .45 } }
  const model = buildShip({ hull, structures: [fore, aft], towerMount: { x: 0, y: 0 }, armorBonus: 0, weapons: [] })
  model.scale.setScalar(1)
  model.updateMatrixWorld(true)
  const mastheads = model.getObjectsByProperty('name', 'national-bridge').map(bridge => {
    const shape = bridgeShape(bridge.parent!.userData.partId)!
    return bridge.localToWorld(new Vector3(shape.mastX, 1, 0))
  })
  const wires = signalRigging(frame, [aft, fore]).geometry.getAttribute('position')
  const vertices = Array.from({ length: wires.count }, (_, i) => new Vector3().fromBufferAttribute(wires, i))
  for (const mast of mastheads) expect(vertices.some(p => p.distanceTo(mast) < 1e-5)).toBe(true)
  expect(wires.array).toEqual(signalRigging(frame, [fore, aft]).geometry.getAttribute('position').array)
  const stack = { ...structures.find(s => s.category === 'funnel')!, mount: { x: 0, y: 0 }, footprint: { beam: .5, length: .18 } }
  const blocked = signalRigging(frame, [fore, stack, aft]).geometry.getAttribute('position')
  expect(blocked.count).toBeLessThan(wires.count)
  const chimney = new Box3(new Vector3(-.5, 0, -.25), new Vector3(.5, 3, .25))
  for (let i = 0; i < blocked.count; i++) {
    expect(chimney.containsPoint(new Vector3().fromBufferAttribute(blocked, i))).toBe(false)
  }
})
