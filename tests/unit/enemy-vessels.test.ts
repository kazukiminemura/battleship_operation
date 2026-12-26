import { expect, it } from 'vitest'
import { Box3 } from 'three'
import { enemyClasses } from '../../src/game/data/enemy-classes'
import { makeShipFromTemplate } from '../../src/game/data/masterdata'
import { createShipVisual } from '../../src/game/rendering/combat-ship-visual'
import { shipContactDimensions } from '../../src/game/simulation/ship-contact'

it.each(enemyClasses)('renders $role with its combat envelope and mounted weapons', ({ templateId, role }) => {
  const ship = makeShipFromTemplate({ id: 'foe', templateId, team: 'enemy', x: 0, y: 0, angle: 0 })
  const { model, weaponMounts } = createShipVisual(ship, 1)
  const { length, beam } = shipContactDimensions(ship)
  expect(model.userData.waterlineLength * model.scale.x).toBeCloseTo(length)
  expect(model.userData.waterlineBeam * Math.abs(model.scale.z)).toBeCloseTo(beam)
  expect(weaponMounts.map(m => m.userData.weaponId)).toEqual(ship.weapons.map(w => w.id))
  const has = (name: string) => Boolean(model.getObjectByName(name))
  expect(has('flight-deck')).toBe(role.includes('carrier') || role === 'aviation-battleship')
  expect(has('periscope')).toBe(role.startsWith('submarine'))
  expect(has('search-radar')).toBe(role === 'aa-cruiser')
  expect(has('coastal-hull')).toBe(role.endsWith('-boat'))
  if (role.includes('carrier') || role === 'submarine') {
    expect(has(`historical-${model.userData.historicalClass}`)).toBe(false)
  }
  const deck = model.getObjectByName('flight-deck')
  if (deck) {
    model.rotation.set(0, 0, 0)
    model.scale.setScalar(1)
    model.updateMatrixWorld(true)
    const bounds = new Box3().setFromObject(deck)
    for (const mount of weaponMounts) {
      if (mount.position.x <= bounds.max.x) expect(mount.position.y).toBeGreaterThanOrEqual(bounds.max.y - .001)
    }
  }
})
