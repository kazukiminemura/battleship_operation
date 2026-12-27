import { defaultHLGDesign, designLayoutFromHLG, hlgDesignToLoadout } from '../../src/designer/hlg-system'
import { createInitialState } from '../../src/game/data/masterdata'
import { createShipVisual } from '../../src/game/rendering/combat-ship-visual'
import { Box3, Mesh } from 'three'
import { expect, it } from 'vitest'
import { DRAWING_LENGTH, drawingFrame, hullDrawing } from '../../src/designer/drawing-frame'
import { HULL_CATALOG, NATIONAL_HULLS } from '../../src/game/data/hull-catalog'
import { finishedHull } from '../../src/game/rendering/national-fittings'
import { buildShip } from '../../src/game/rendering/three-ship-designer-renderer'
import { shipFrame } from '../../src/game/rendering/weapon-model'
import { blenderShipPart } from '../../src/game/rendering/blender-battleship'

it.each(['battleship', 'cruiser', 'destroyer'] as const)('keeps a continuous weather deck on %s', kind => {
  const ship = blenderShipPart(kind, 'hull')
  const steel = ship.getObjectByName('blender-surface-hull-deck') as Mesh
  const wood = ship.getObjectByName('blender-surface-hull-timber') as Mesh | undefined
  const belt = ship.getObjectByName('waterline-armour')
  if (kind === 'destroyer') {
    expect(wood).toBeUndefined()
    expect(belt).toBeUndefined()
    expect(steel.geometry.index!.count).toBeGreaterThan(0)
    return
  }
  expect(belt).toBeDefined()
  for (const key of ['position', 'normal', 'uv']) {
    expect(steel.geometry.getAttribute(key)).toBe(wood!.geometry.getAttribute(key))
  }
  const longitudinal = (mesh: Mesh) => Array.from(mesh.geometry.index!.array,
    index => mesh.geometry.getAttribute('position').getX(index))
  const joint = Math.min(...longitudinal(steel))
  expect(joint).toBeGreaterThan(0)
  expect(joint).toEqual(Math.max(...longitudinal(wood!)))
})

function byName(name: string) {
  const hull = NATIONAL_HULLS.find(h => h.name === name)
  if (!hull) throw new Error(name)
  return hull
}

it('distinguishes national paint and recognition bands without mutating stock models', () => {
  const stock = HULL_CATALOG.find(h => h.shipType === 'destroyer')!
  const paint = (hull: typeof stock) => {
    const mesh = finishedHull(hull, shipFrame(hull)).getObjectByName('blender-surface-hull-paint') as Mesh
    return mesh.material
  }
  const original = paint(stock)
  const countries = ['日', '米', '英', '独'].map(code => byName('駆逐艦Ⅰ(' + code + ')'))
  expect(new Set([original, ...countries.map(paint)]).size).toBe(5)
  expect(paint(stock)).toBe(original)
  for (const [index, hull] of countries.entries()) {
    expect(finishedHull(hull, shipFrame(hull)).getObjectsByProperty('name', 'recognition-band')).toHaveLength(index + 1)
  }
})

it.each([
  ['空母Ⅰ(日)', 'flight-deck'], ['潜水空母Ⅰ(日)', 'periscope'], ['航空戦艦Ⅰ(日)', 'landing-guide'],
  ['双胴戦艦(日)', 'pontoon'], ['潜水艦Ⅰ(日)', 'pressure-hull'], ['ドリル戦艦(日)', 'drill'],
  ['アヒル駆逐艦(日)', 'bill'],
])('shows %s fittings on the shell and in orthographic drawings', (name, fitting) => {
  const hull = byName(name!)
  const model = buildShip({ hull, armorBonus: 0, weapons: [], structures: [], towerMount: { x: 0, y: 0 } })
  const shell = model.getObjectByName('blender-hull')!
  expect(shell.getObjectByName(fitting!)).toBeDefined()
  if (fitting === 'pontoon') expect(shell.getObjectsByProperty('name', fitting)).toHaveLength(2)
  const lines = hullDrawing(drawingFrame(hull))
  for (const path of [lines.plan, lines.side]) {
    expect(path).toContain('L')
    expect(path).not.toMatch(/NaN|Infinity/)
  }
})

it.each([['ドリル戦艦(日)', .2], ['超巨大ドリル戦艦(日)', .3]] as const)(
  'keeps the extended drill on %s inside the drawings and in battle', (name, reach) => {
    const hull = byName(name)
    const frame = drawingFrame(hull)
    const shell = finishedHull(hull, frame.model)
    const drill = new Box3().setFromObject(shell)
    expect(drill.max.x / frame.model.l).toBeCloseTo(.5 + reach)
    expect(500 + drill.max.x * frame.scale).toBeLessThan(frame.drawingWidth)
    expect(frame.drawingWidth).toBeCloseTo(1000 + DRAWING_LENGTH * reach)
    const design = defaultHLGDesign(hull)
    const loadout = hlgDesignToLoadout(hull, design)
    const state = createInitialState(hull.shipType, 1, loadout, hull.templateId, 0, undefined, designLayoutFromHLG(hull, design))
    const ship = state.entities.get('ship.player')
    if (ship?.kind !== 'ship') throw new Error(name)
    const visual = createShipVisual(ship, 1)
    expect(visual.model.getObjectByName('drill-ridge')).toBeDefined()
  })
