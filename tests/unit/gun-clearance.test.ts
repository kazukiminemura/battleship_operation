import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { HULL_CATALOG, NATIONAL_HULLS } from '../../src/game/data/hull-catalog'
import { MODEL_UNITS_PER_METRE } from '../../src/game/data/ship-dimensions'
import { gunMountGeometry, normalizedMountHeight } from '../../src/game/data/gun-mount-geometry'
import { barrelsInterfere, gunClearance as measureClearance, previewWeapon } from '../../src/designer/gun-clearance'
import { addWeapon, shipFrame } from '../../src/game/rendering/weapon-model'
import { canPlaceHLGPart, defaultHLGDesign, designLayoutFromHLG, hlgDesignToLoadout, hlgGridSpec, HLG_PART_BY_ID, makeComponent, normalizeHLGDesign, validateHLGDesign } from '../../src/designer/hlg-system'
import { makePlacementComponents } from '../../src/designer/design-placement'
import { createInitialState } from '../../src/game/data/masterdata'
import type { ShipEntity } from '../../src/game/simulation/types'
import { combatShipPreviewConfig } from '../../src/game/rendering/combat-ship-config'
import { buildShip } from '../../src/game/rendering/three-ship-designer-renderer'

const hull = HULL_CATALOG.find(h => h.templateId === 'hull.battleship.basic')!
const gun = HLG_PART_BY_ID['part.weapon.weapon.gun.406mm.twin']!
const spec = hlgGridSpec(hull)
const gunClearance = (component: Parameters<typeof measureClearance>[0], part: typeof gun) => measureClearance(component, part, hull, spec)
const front = makeComponent(gun, { c: spec.centerC, r: spec.topR + 68 }, 0, 0)
const rear = makeComponent(gun, { c: spec.centerC, r: spec.topR + 78 }, 0, 0)
const blank = { ...defaultHLGDesign(hull), components: [] }

it.each([
  ['hull.battleship.basic', 126, 148],
] as const)('separates the AA decks on %s and repairs the old factory layout without losing parts', (id, stackRow, gunRow) => {
  const ship = HULL_CATALOG.find(h => h.templateId === id)!
  const legacy = defaultHLGDesign(ship)
  const stack = legacy.components.find(c => c.category === 'funnel')!
  const aft = legacy.components.find(c => c.partId.endsWith('155mm.l60') && c.cell.r > 120)!
  stack.cell.r = stackRow
  aft.cell.r = gunRow
  expect(validateHLGDesign(ship, legacy)).toEqual([expect.stringMatching(/戦艦艦橋.*大型煙突.*重な/)])
  legacy.gridVersion = 4
  for (const component of legacy.components) delete component.factoryGallery
  const fixed = normalizeHLGDesign(ship, legacy)
  expect(fixed.components.map(c => c.instanceId)).toEqual(legacy.components.map(c => c.instanceId))
  expect(validateHLGDesign(ship, fixed)).toEqual([])
  expect(normalizeHLGDesign(ship, fixed)).toEqual(fixed)
  const layout = designLayoutFromHLG(ship, fixed)
  const state = createInitialState(ship.shipType, 1, hlgDesignToLoadout(ship, fixed), id, 0, undefined, layout)
  const model = buildShip(combatShipPreviewConfig(state.entities.get('ship.player') as ShipEntity))
  model.updateMatrixWorld(true)
  const bounds = (section: string) => new THREE.Box3().setFromObject(model.getObjectByName('yamato-' + section + '-fittings')!, true)
  expect(bounds('bridge').min.x).toBeGreaterThan(bounds('funnel').max.x)
})

describe('weapon size by power per shot', () => {
  function modelSize(id: string, ship = hull, rotation: 0 | 90 = 0) {
    const part = HLG_PART_BY_ID['part.weapon.weapon.' + id]!
    const grid = hlgGridSpec(ship)
    const component = makeComponent(part, { c: grid.centerC, r: 50 }, rotation)
    const root = new THREE.Group()
    addWeapon(root, previewWeapon(component, part, grid), shipFrame(ship))
    return new THREE.Box3().setFromObject(root, true).getSize(new THREE.Vector3())
  }

  it('increases both width and reach across kit and custom main batteries', () => {
    const sizes = ['127mm.ap', '203mm', '406mm.twin', '460mm', '508mm.long'].map(id => modelSize('gun.' + id))
    for (const [i, size] of sizes.slice(1).entries()) {
      expect(size.x).toBeGreaterThan(sizes[i]!.x)
      expect(size.z).toBeGreaterThan(sizes[i]!.z)
    }
  })

  it.each(['gun.406mm.twin', 'secondary.rapid.76mm', 'aa.20mm.dd', 'torpedo.quantum', 'missile.large'])(
    'preserves dimensions across deck grids and rotations for %s', id => {
      const size = modelSize(id)
      const rotated = modelSize(id, HULL_CATALOG.find(h => h.shipType === 'destroyer')!, 90)
      expect(rotated.x).toBeCloseTo(size.z, 5)
      expect(rotated.z).toBeCloseTo(size.x, 5)
      expect(rotated.y).toBeCloseTo(size.y, 5)
    })

  it.each([
    ['gun.gravity', 'gun.wave'],
    ['secondary.rapid.76mm', 'secondary.gatling.356mm'],
    ['aa.20mm.dd', 'aa.pulse-laser'],
    ['torpedo.533mm.basic', 'torpedo.quantum'],
    ['missile.antiship.dd', 'missile.large'],
  ])('reserves more cells and a larger model for %s → %s', (small, large) => {
    const size = (id: string) => {
      const part = HLG_PART_BY_ID['part.weapon.weapon.' + id]!
      const component = makeComponent(part, { c: spec.centerC, r: 90 }, 0)
      const body = gunClearance(component, part).body!
      return { cells: part.footprint.w * part.footprint.h, area: body.w * body.l }
    }
    const a = size(small), b = size(large)
    expect(b.cells).toBeGreaterThan(a.cells)
    expect(b.area).toBeGreaterThan(a.area)
  })

  it('fits the enlarged wave cannon on the centreline of a large battleship', () => {
    const ship = NATIONAL_HULLS.find(h => h.templateId === 'hull.national.jp.bb.8')!
    const grid = hlgGridSpec(ship)
    const part = HLG_PART_BY_ID['part.weapon.weapon.gun.wave']!
    const design = { ...defaultHLGDesign(ship), components: [] }
    const cell = { c: grid.centerC, r: grid.topR + Math.floor(grid.lengthCells * .4) }
    expect(canPlaceHLGPart(ship, design, part, cell, 0, 0)).toBe(true)
  })

  it('retains a saved battery and reports overlap when a larger housing no longer fits', () => {
    const part = HLG_PART_BY_ID['part.weapon.weapon.gun.gravity']!
    const components = [80, 90].map(r => makeComponent(part, { c: spec.centerC, r }, 0))
    const loaded = normalizeHLGDesign(hull, { ...blank, components })
    expect(loaded.components.map(c => c.cell)).toEqual(components.map(c => c.cell))
    expect(validateHLGDesign(hull, loaded).join()).toMatch(/重なって|干渉/)
  })
})

describe('height-aware gun clearance', () => {
  it('checks overhanging AA galleries against barrels after rotating the bridge', () => {
    const bridge = HLG_PART_BY_ID['part.bridge.bb']!
    for (const angle of [0, 90, 180, 270] as const) {
      const placed = makeComponent(bridge, { c: spec.centerC, r: 100 }, angle, 0)
      placed.factoryGallery = true
      const result = gunClearance(placed, bridge)
      const gallery = result.decks![2]!
      const probe = { body: null, barrels: [gallery] }
      expect(barrelsInterfere(probe, result)).toBe(true)
      expect(barrelsInterfere(probe, { ...result, decks: [] })).toBe(false)
    }
  })

  it('blocks 46 cm housings even with a gap between their plan icons', () => {
    const heavy = HLG_PART_BY_ID['part.weapon.weapon.gun.460mm']
    if (!heavy) throw new Error('Missing gun.460mm')
    const first = makeComponent(heavy, { c: spec.centerC - 5, r: 100 }, 0, 0)
    const second = { c: spec.centerC + 5, r: 100 }
    expect(second.c - first.cell.c).toBeGreaterThan(heavy.footprint.w)
    expect(canPlaceHLGPart(hull, blank, heavy, second, 0, 0)).toBe(true)
    expect(canPlaceHLGPart(hull, { ...blank, components: [first] }, heavy, second, 0, 0)).toBe(false)
  })

  it('rejects a secondary gun in the path of a rotated triple torpedo rack', () => {
    const secondary = HLG_PART_BY_ID['part.weapon.weapon.secondary.127mm.bb']
    if (!secondary) throw new Error('Missing secondary.127mm.bb')
    const rack = HLG_PART_BY_ID['part.weapon.weapon.torpedo.610mm.bb']
    if (!rack) throw new Error('Missing torpedo.610mm.bb')
    const cell = { c: spec.centerC, r: 105 }
    const single = makeComponent(secondary, { c: spec.centerC, r: 100 }, 0, 0)
    const design = { ...blank, components: [single] }
    expect(canPlaceHLGPart(hull, design, rack, cell, 0, 1, 0, 3)).toBe(true)
    expect(canPlaceHLGPart(hull, design, rack, { ...cell, r: 106 }, 90, 1, 0, 3)).toBe(true)
    for (const rotation of [90, 270] as const) {
      expect(canPlaceHLGPart(hull, design, rack, cell, rotation, 1, 0, 3)).toBe(false)
      const rotated = { ...makeComponent(rack, cell, rotation, 1), barrels: 3 }
      expect(gunClearance(rotated, rack).barrels).toHaveLength(3)
      expect(canPlaceHLGPart(hull, { ...blank, components: [rotated] }, secondary, single.cell, 0, 0)).toBe(false)
    }
  })

  it('keeps the full Blender gun reach, including the elevated second turret', () => {
    const heavy = HLG_PART_BY_ID['part.weapon.weapon.gun.460mm']
    if (!heavy) throw new Error('Missing gun.460mm')
    const design = { ...blank, components: [makeComponent(heavy, { c: spec.centerC, r: 90 }, 0, 0)] }
    const cell = { c: spec.centerC, r: 110 }
    expect(canPlaceHLGPart(hull, design, heavy, cell, 0, 0, 0, 3)).toBe(false)
    expect(canPlaceHLGPart(hull, design, heavy, cell, 0, 0, 6, 3)).toBe(true)
  })

  it('keeps standard and oversized gun tubes in proportion to their turret housings', () => {
    const small = gunMountGeometry('weapon.gun.127mm.twin', 'gun', 3.75, 3.75)
    const large = gunMountGeometry('weapon.gun.406mm.twin', 'gun', 6.25, 8.75)
    const hyper = gunMountGeometry('weapon.gun.1000mm.hyper', 'gun', 11.25, 18.75)
    const aa = gunMountGeometry('weapon.aa.20mm.dd', 'aa', 1.25, 1.25)
    for (const g of [small, large, hyper, aa]) {
      expect(g.barrelLength).toBeGreaterThan(0)
      expect(g.barrelRoot).toBeLessThan(g.bodyLength / 2)
      expect(g.barrelRoot + g.barrelLength).toBeLessThanOrEqual(g.bodyLength * 1.8)
    }
    expect(large.barrelLength).toBeGreaterThan(small.barrelLength)
    expect(hyper.barrelLength).toBeGreaterThan(large.barrelLength)
    expect(aa.barrelLength).toBeLessThan(small.barrelLength)
  })

  it('rejects barrel contact beyond a non-overlapping turret footprint and accepts superfiring clearance', () => {
    // Allow room for the 40.6 cm gunhouse itself before testing the barrel overhang.
    const rear = makeComponent(gun, { c: spec.centerC, r: front.cell.r + 14 }, 0, 0)
    const design = { ...blank, components: [front] }
    expect(canPlaceHLGPart(hull, blank, gun, front.cell, 0, 0)).toBe(true)
    expect(canPlaceHLGPart(hull, blank, gun, rear.cell, 0, 0)).toBe(true)
    expect(canPlaceHLGPart(hull, design, gun, rear.cell, 0, 0, 0)).toBe(false)
    expect(canPlaceHLGPart(hull, design, gun, rear.cell, 0, 0, 4)).toBe(true)
    expect(validateHLGDesign(hull, { ...blank, components: [front, rear] }).some(w => w.includes('砲身'))).toBe(true)
    expect(validateHLGDesign(hull, { ...blank, components: [front, { ...rear, mountHeight: 4 }] })).toEqual([])
    // A low rear gun cannot shoot through the pedestal of a raised front turret.
    expect(barrelsInterfere(gunClearance({ ...front, mountHeight: 4 }, gun), gunClearance(rear, gun))).toBe(true)
  })

  it('detects crossing barrels, and respects all four placement directions', () => {
    // A one-cell icon no longer shrinks a battleship turret. Use the actual light gun.
    const small = HLG_PART_BY_ID['part.weapon.weapon.gun.100mm.l30']!
    const a = makeComponent(small, { c: 10, r: 20 }, 0, 0)
    // Cross the muzzle ends beyond both rings, clear of the raised pedestal.
    const b = makeComponent(small, { c: 7, r: 18 }, 90, 0)
    const ca = gunClearance(a, small), cb = gunClearance(b, small)
    expect(barrelsInterfere({ body: null, barrels: ca.barrels }, { body: null, barrels: cb.barrels })).toBe(true)
    expect(barrelsInterfere(gunClearance({ ...a, mountHeight: 4 }, small), cb)).toBe(false)
    for (const rotation of [0, 90, 180, 270] as const) {
      const delta = rotation === 0 ? { c: 0, r: -1 } : rotation === 90 ? { c: 1, r: 0 } : rotation === 180 ? { c: 0, r: 1 } : { c: -1, r: 0 }
      const target = makeComponent(small, { c: a.cell.c + delta.c, r: a.cell.r + delta.r }, rotation, 0)
      expect(barrelsInterfere(gunClearance({ ...a, rotation }, small), gunClearance(target, small))).toBe(true)
    }
  })

  it('keeps tall structures blocked and ignores machinery below deck', () => {
    const bridge = HLG_PART_BY_ID['part.bridge.bb']!, boiler = HLG_PART_BY_ID['part.boiler.heavy']!
    const raised = gunClearance({ ...rear, mountHeight: 8 }, gun)
    expect(barrelsInterfere(raised, gunClearance({ ...front, partId: bridge.partId }, bridge))).toBe(true)
    expect(barrelsInterfere(raised, gunClearance({ ...front, partId: boiler.partId }, boiler))).toBe(false)
    expect(canPlaceHLGPart(hull, { ...blank, components: [front] }, gun, front.cell, 0, 0, 8)).toBe(false)
  })

  it('preserves mount height through symmetric placement, save normalization and launch', () => {
    const aa = Object.values(HLG_PART_BY_ID).find(p => p.type === 'aa' && p.allowedShipClasses.includes('battleship'))!
    const pair = makePlacementComponents(hull, blank, aa, { c: spec.centerC - 7, r: 80 }, 0, 0, true, 6)
    expect(pair).toHaveLength(2)
    expect(pair.map(p => p.mountHeight)).toEqual([6, 6])
    const legacy = normalizeHLGDesign(hull, { ...blank, components: [front] })
    expect(normalizedMountHeight(legacy.components[0]!.mountHeight)).toBe(0)
    expect([undefined, NaN, Infinity, -4, 3, 20].map(normalizedMountHeight)).toEqual([0, 0, 0, 0, 4, 8])
    const design = { ...blank, components: [front, { ...rear, mountHeight: 4 }] }
    const layout = designLayoutFromHLG(hull, design), loadout = hlgDesignToLoadout(hull, design)
    expect(loadout[0]!.mounts!.map(m => m.mountHeight)).toEqual([0, 4])
    const state = createInitialState('battleship', 1, loadout, hull.templateId, 0, undefined, layout)
    const entity = state.entities.get('ship.player') as ShipEntity
    expect(entity.weapons[0]!.mounts!.map(m => m.mountHeight)).toEqual([0, 4])
    const config = combatShipPreviewConfig(entity)
    expect(config.weapons.map(w => w.mountHeight)).toEqual([0, 4])
    const raisedModel = buildShip(config)
    const lowerModel = buildShip({ ...config, weapons: config.weapons.map(w => ({ ...w, mountHeight: 0 })) })
    const raisedMount = raisedModel.children.find(p => p.userData['designInstanceId'] === rear.instanceId)!
    const lowerMount = lowerModel.children.find(p => p.userData['designInstanceId'] === rear.instanceId)!
    // Pedestals and tubes use hull metres, independent of deck grid compression.
    expect(raisedMount.position.y - lowerMount.position.y).toBeCloseTo(4 * MODEL_UNITS_PER_METRE)
    const pedestal = raisedModel.getObjectByName(`gun-pedestal-${rear.instanceId}`) as THREE.Mesh
    const bounds = new THREE.Box3().setFromObject(pedestal)
    expect(bounds.max.y - bounds.min.y).toBeCloseTo(4 * MODEL_UNITS_PER_METRE)
    expect(bounds.max.y).toBeCloseTo(raisedMount.position.y)
    // The metric tube includes its breech, inside the armoured housing.
    const local = raisedMount.clone()
    local.rotation.set(0, 0, 0)
    local.position.set(0, 0, 0)
    local.updateMatrixWorld(true)
    const barrel = new THREE.Box3().setFromObject(local.getObjectByName('gun-barrel-1')!, true)
    const housing = new THREE.Box3().setFromObject(local.getObjectByName('gun-turret-housing')!, true)
    expect(barrel.max.z - barrel.min.z).toBeCloseTo(.406 * 45 * MODEL_UNITS_PER_METRE, 4)
    expect(barrel.max.z).toBeLessThan(housing.max.z)
    expect(barrel.max.z).toBeGreaterThan(housing.min.z)
    expect(barrel.min.z).toBeLessThan(housing.min.z)
  })
})
