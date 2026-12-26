import { expect, it } from 'vitest'
import { makeShipFromTemplate } from '../../src/game/data/masterdata'
import { projectBow } from '../../src/game/rendering/bow-profile'
import { createShipVisual } from '../../src/game/rendering/combat-ship-visual'
import { measureTurrets } from '../../src/game/rendering/turret-geometry'
import { shipContactDimensions } from '../../src/game/simulation/ship-contact'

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
