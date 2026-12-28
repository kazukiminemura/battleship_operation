import { Box3, Mesh, MeshStandardMaterial, Object3D, Raycaster, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { makeShipFromTemplate } from '../../src/game/data/masterdata'
import { combatModelScale, hullMetres, MODEL_UNITS_PER_METRE } from '../../src/game/data/ship-dimensions'
import { projectBow } from '../../src/game/rendering/bow-profile'
import { createShipVisual, shipDetail } from '../../src/game/rendering/combat-ship-visual'
import { enemyCards } from '../../src/game/rendering/enemy-preview'
import { gunPitchAxis } from '../../src/game/rendering/gun-pitch'
import { measureTurrets } from '../../src/game/rendering/turret-geometry'
import { blockedByStructure } from '../../src/game/simulation/gun-line-of-fire'
import { shipContactDimensions } from '../../src/game/simulation/ship-contact'
import type { DeckBox } from '../../src/game/simulation/turret-clearance'

it.each([
  ['hull.enemy.boat', '高速ボート', 1],
  ['hull.enemy.patrol', '哨戒艇', 1],
  ['hull.enemy.transport', '輸送船', 0],
] as const)('matches %s visuals to its collision envelope and active guns', (templateId, name, count) => {
  const ship = makeShipFromTemplate({ id: 'contact', templateId, team: 'enemy', x: 0, y: 0, angle: 0 })
  const { model, weaponMounts, gallery } = createShipVisual(ship, 1)
  const { length, beam } = shipContactDimensions(ship)
  expect(model.name).toBe(name)
  expect(model.userData.waterlineLength * model.scale.x).toBeCloseTo(length)
  expect(model.userData.waterlineBeam * Math.abs(model.scale.z)).toBeCloseTo(beam)
  for (const direction of [1, -1]) {
    const bow = projectBow(model, direction)!
    expect(bow.sides.every(side => side.length >= 2)).toBe(true)
  }
  expect(gallery).toHaveLength(0)
  expect(weaponMounts).toHaveLength(count)
  const turrets = measureTurrets(ship)
  expect(turrets).toHaveLength(count)
  for (const turret of turrets) {
    expect(turret.x).toBeGreaterThan(0)
    expect(turret.x).toBe(weaponMounts[turret.visual]!.position.x)
  }
})

const craft = ['boat', 'patrol', 'torpedo-boat', 'missile-boat', 'transport']

function spawn(role: string) {
  return makeShipFromTemplate({ id: 'coast', templateId: 'hull.enemy.' + role, team: 'enemy', x: 0, y: 0, angle: 0 })
}

function triangles(model: Object3D) {
  let total = 0
  model.traverseVisible(node => {
    if (node instanceof Mesh) total += (node.geometry.index?.count ?? node.geometry.getAttribute('position').count) / 3
  })
  return total
}

it.each(craft)('fits the %s to its full draught, preserves the loadout and shares the archive buffers', role => {
  const ship = spawn(role)
  const { model, weaponMounts } = createShipVisual(ship, 1)
  const { length, beam, draft } = hullMetres(ship.templateId, 'destroyer')
  const card = enemyCards.find(enemy => enemy.id === ship.templateId)!.build()
  const hull = model.children[0] as Mesh
  expect(hull.name).toBe('coastal-hull')
  expect(hull.geometry === (card.children[0] as Mesh).geometry).toBe(true)
  expect(weaponMounts.map(m => m.userData.weaponId)).toEqual(ship.weapons.map(w => w.id))
  expect(model.userData.funnelOutlets.length).toBe(role === 'transport' || role === 'patrol' ? 1 : 0)
  model.rotation.set(0, 0, 0)
  model.scale.setScalar(1)
  model.updateMatrixWorld(true)
  const bounds = new Box3().setFromObject(model, true)
  expect(bounds.min.y).toBeCloseTo(-draft * MODEL_UNITS_PER_METRE, 5)
  for (const sign of [-1, 1]) {
    const end = sign < 0 ? bounds.min : bounds.max
    expect(end.x).toBeCloseTo(sign * length * MODEL_UNITS_PER_METRE / 2, 5)
    expect(end.z).toBeCloseTo(sign * beam * MODEL_UNITS_PER_METRE / 2, 5)
  }
  for (const mesh of model.children.filter((n): n is Mesh => n instanceof Mesh)) {
    const material = mesh.material as MeshStandardMaterial
    expect(Boolean(material.normalMap && material.roughnessMap && material.vertexColors)).toBe(true)
    const g = mesh.geometry
    expect(g.userData.tacticalIndexCount % 3).toBe(0)
    expect(g.userData.tacticalIndexCount).toBeLessThan(g.index!.count)
    const normals = g.getAttribute('normal')
    const v = new Vector3()
    let min = 1
    for (let i = 0; i < normals.count; i++) min = Math.min(min, v.fromBufferAttribute(normals, i).lengthSq())
    expect(min, mesh.name).toBeGreaterThan(.99)
  }
})

it.each(craft)('omits fine rigging on the tactical %s while retaining the wake and smoke origins', role => {
  const ship = spawn(role)
  expect(shipDetail(ship, .1, true)).toBe('distant')
  const full = createShipVisual(ship, 1)
  const tactical = createShipVisual(ship, .5, undefined, true)
  const far = createShipVisual(ship, .1, undefined, true, true)
  expect(triangles(tactical.model)).toBeLessThan(triangles(full.model))
  expect(triangles(far.model)).toBeLessThan(triangles(tactical.model))
  expect(far.model.children.length).toBe(1)
  expect(far.model.userData.shellEnds[1].length).toBeGreaterThan(0)
  expect(far.model.userData.funnelOutlets).toEqual(full.model.userData.funnelOutlets)
  expect(tactical.weaponMounts.map(m => m.userData.weaponId)).toEqual(ship.weapons.map(w => w.id))
})

it.each(craft.slice(0, 4))('leaves the outward gun arc clear and keeps the %s wheelhouse in fire control', role => {
  const ship = spawn(role)
  const structures: DeckBox[] = []
  const mounts = measureTurrets(ship, [], structures)
  ship.traverse = { mounts, orders: [], structures }
  expect(mounts.length).toBe(1)
  const turret = mounts[0]!
  const { model, weaponMounts } = createShipVisual(ship, 1)
  model.rotation.set(0, 0, 0)
  model.scale.setScalar(1)
  const mount = weaponMounts[turret.visual]!
  const axis = gunPitchAxis(mount)!
  const scale = combatModelScale(ship.templateId)
  const origin = { x: turret.x * scale, y: 0, z: turret.barrel!.height * scale }
  expect(blockedByStructure(ship, origin, { ...origin, x: -500 })).toBe(true)
  const fixed = model.children.filter(node => !node.userData.weaponId)
  for (let angle = -90; angle <= 90; angle += 5) {
    mount.rotation.y = turret.home + angle * Math.PI / 180
    model.updateMatrixWorld(true)
    const pivot = axis.getWorldPosition(new Vector3())
    const direction = new Vector3(0, 0, -1).transformDirection(axis.matrixWorld)
    expect(pivot.y).toBeCloseTo(turret.barrel!.height, 6)
    const hits = new Raycaster(pivot, direction).intersectObjects(fixed, true)
    expect(hits.length, role + ' at ' + angle + '°').toBe(0)
  }
})

// Merging the mast into the roof would create a false obstruction just above it.
it.each([['boat', 162, 2.5], ['patrol', 161.5, 11], ['torpedo-boat', 151.5, 2]] as const)(
  'preserves the clear shot just over the %s cabin', (role, bearing, elevation) => {
    const ship = spawn(role)
    const structures: DeckBox[] = []
    const mounts = measureTurrets(ship, [], structures)
    ship.traverse = { mounts, structures, orders: [] }
    const scale = combatModelScale(ship.templateId)
    const origin = { x: mounts[0]!.x * scale, y: 0, z: mounts[0]!.barrel!.height * scale }
    const rad = Math.PI / 180
    const target = {
      x: origin.x + 1000 * Math.cos(bearing * rad),
      y: 1000 * Math.sin(bearing * rad),
      z: origin.z + 1000 * Math.tan(elevation * rad),
    }
    expect(blockedByStructure(ship, origin, target)).toBe(false)
  })
