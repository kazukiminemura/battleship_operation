import { Box3, Mesh, Vector3, type Group } from 'three'
import { expect, it } from 'vitest'
import { defaultHLGDesign, designLayoutFromHLG, hlgDesignToLoadout, towerMountFromHLG } from '../../src/designer/hlg-system'
import { prototypeHull } from '../../src/game/campaign/hull-research'
import { createInitialState, type PlayerShipType } from '../../src/game/data/masterdata'
import { MODEL_UNITS_PER_METRE as metre } from '../../src/game/data/ship-dimensions'
import { combatShipPreviewConfig } from '../../src/game/rendering/combat-ship-config'
import { buildShip, designerCameraDistance } from '../../src/game/rendering/three-ship-designer-renderer'
import { MOUNT_LENGTH_SCALE } from '../../src/game/rendering/weapon-model'

function fixture(type: PlayerShipType) {
  const hull = prototypeHull(type)
  const design = defaultHLGDesign(hull)
  const layout = designLayoutFromHLG(hull, design)
  const towerMount = towerMountFromHLG(hull, design)
  return { hull, design, layout, config: { hull, towerMount, armorBonus: 0, ...layout } }
}

function fitting(model: Group, name: string) {
  const mesh = model.getObjectByName(name)
  if (!(mesh instanceof Mesh)) throw new Error('Missing ' + name)
  model.scale.setScalar(1)
  model.updateMatrixWorld(true)
  return mesh
}

it('moves closer in the wide dock but leaves room for a tall mast', () => {
  const distance = designerCameraDistance(10, 5, 2)
  expect(distance).toBeLessThan(designerCameraDistance(10, 2, 2))
  expect(designerCameraDistance(10, 5, 3)).toBeGreaterThan(distance)
})

it.each(['destroyer', 'cruiser', 'battleship'] as const)('carries the %s deck fittings and physical UVs into battle', type => {
  const { hull, design, layout, config } = fixture(type)
  const state = createInitialState(type, 1, hlgDesignToLoadout(hull, design), hull.templateId, 0, config.towerMount, layout)
  const player = state.entities.get('ship.player')
  if (player?.kind !== 'ship') throw new Error('Missing player')
  const dock = buildShip({ ...config, weapons: config.weapons.map(w => ({ ...w, selected: true })) })
  const battle = buildShip(combatShipPreviewConfig(player))
  const boat = type === 'battleship' ? 'motor-launch' : 'boat-deck'
  for (const name of [boat, 'foredeck-breakwater', 'deck-waterway']) {
    const a = fitting(dock, name), b = fitting(battle, name)
    expect(a.geometry).toBe(b.geometry)
    expect(a.matrixWorld.elements).toEqual(b.matrixWorld.elements)
    const bounds = new Box3().setFromObject(a, true)
    expect(bounds.min.y).toBeGreaterThan(0)
    expect(Math.max(-bounds.min.z, bounds.max.z)).toBeLessThanOrEqual(dock.userData.waterlineBeam * .501)
  }
  const deck = fitting(dock, 'blender-surface-hull-' + (type === 'destroyer' ? 'deck' : 'timber'))
  const pos = deck.geometry.getAttribute('position'), uv = deck.geometry.getAttribute('uv')
  const scale = deck.getWorldScale(new Vector3())
  for (let i = 0; i < pos.count; i++) {
    expect(uv.getX(i)).toBeCloseTo(pos.getX(i) * scale.x / metre, 4)
    expect(uv.getY(i)).toBeCloseTo(pos.getZ(i) * scale.z / metre, 4)
  }
})

it.each(['destroyer', 'cruiser'] as const)('clears optional %s fittings when a part is removed or moved over them', type => {
  const { config } = fixture(type)
  const model = buildShip(config)
  const structures = config.structures.filter(s => s.category !== 'funnel')
  expect(buildShip({ ...config, structures }).getObjectByName('boat-deck')).toBeUndefined()
  for (const name of ['boat-deck', 'foredeck-breakwater']) {
    const box = new Box3().setFromObject(fitting(model, name), true)
    const x = box.getCenter(new Vector3()).x
    const mount = { x: 0, y: -x / (MOUNT_LENGTH_SCALE * model.userData.waterlineLength) }
    const occupied = { ...config, weapons: [{ ...config.weapons[0]!, mount, mountHeight: 0 }] }
    expect(buildShip(occupied).getObjectByName(name)).toBeUndefined()
    expect(buildShip(config).getObjectByName(name)).toBeDefined()
  }
})
