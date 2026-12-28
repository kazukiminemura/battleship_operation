import { Box3, Mesh, Raycaster, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { createShipVisual } from '../../src/game/rendering/combat-ship-visual'
import { enemyCards } from '../../src/game/rendering/enemy-preview'
import { gunPitchAxis } from '../../src/game/rendering/gun-pitch'
import { measureTurrets } from '../../src/game/rendering/turret-geometry'
import { FLAGSHIP_ID } from '../../src/game/simulation/mission'
import type { ShipEntity } from '../../src/game/simulation/types'

const stages = [10, 20, 60]

function flagship(stage: number) {
  const ship = createInitialState('battleship', stage).entities.get(FLAGSHIP_ID) as ShipEntity
  const { model, weaponMounts } = createShipVisual(ship, 1)
  model.rotation.set(0, 0, 0)
  model.scale.setScalar(1)
  model.updateMatrixWorld(true)
  return { ship, model, shell: model.children[0]!, weaponMounts }
}

it.each(stages)('uses the same bounded flagship shell in battle and the archive at stage %i', stage => {
  const { ship, model, shell, weaponMounts } = flagship(stage)
  const card = enemyCards.find(e => e.id === ship.superweapon)!.build()
  const hull = shell.getObjectByName('flagship-hull') as Mesh
  expect(shell.name).toBe(ship.superweapon)
  expect(shell.children.map(child => child.name)).toEqual(['flagship-hull', 'flagship-plate', 'flagship-lamps'])
  expect(model.getObjectByName('blender-hull')).toBeUndefined()
  const archive = card.getObjectByName('flagship-hull') as Mesh
  expect(archive === hull).toBe(false)
  expect(archive.geometry === hull.geometry).toBe(true)
  expect(hull.geometry.getAttribute('normal').count).toBe(hull.geometry.getAttribute('position').count)
  expect(weaponMounts.map(m => m.userData.weaponId)).toEqual(ship.weapons.map(w => w.id))
  const { waterlineLength, waterlineBeam, shellEnds, funnelOutlets } = model.userData
  const { min, max } = new Box3().setFromObject(shell, true)
  expect(min.x).toBeCloseTo(-waterlineLength / 2, 4)
  expect(max.x).toBeCloseTo(waterlineLength / 2, 4)
  expect(Math.max(-min.z, max.z)).toBeLessThanOrEqual(waterlineBeam / 2 + 1e-5)
  expect(min.y).toBeLessThan(0)
  expect(max.y).toBeGreaterThan(1)
  expect(shellEnds[-1].length).toBeGreaterThan(0)
  expect(shellEnds[1].length).toBeGreaterThan(0)
  expect(funnelOutlets.length).toBe(2)
  expect(model.getObjectsByProperty('name', 'flagship-mantlet').length).toBe(ship.superweapon === '大和城' ? 3 : 0)
})

it.each(stages)('keeps the measured gun pivots and clears the resting and outward arcs at stage %i', stage => {
  const { ship, model, shell, weaponMounts } = flagship(stage)
  const turrets = measureTurrets(ship).filter(t => t.barrel && t.slot < 5)
  expect(turrets.length).toBe(5)
  for (const { visual, x, z, home, barrel } of turrets) {
    const mount = weaponMounts[visual]!
    const axis = gunPitchAxis(mount)!
    expect(barrel!.offsets.length).toBeGreaterThan(0)
    const heavy = ship.superweapon === '大和城' && mount.userData.weaponType === 'gun'
    expect(axis.getObjectsByProperty('name', 'flagship-jacket').length).toBe(heavy ? 2 : 0)
    expect(mount.position.x).toBeCloseTo(x, 6)
    expect(mount.position.z).toBeCloseTo(z, 6)
    expect(mount.rotation.y).toBeCloseTo(home, 6)
    expect(axis.getWorldPosition(new Vector3()).y).toBeCloseTo(barrel!.height, 6)
    // Trace beyond the muzzle through the outward sector, up to the muzzle on the return sweep.
    for (let step = 0; step < 12; step++) {
      mount.rotation.y = home + Math.PI * step / 6
      axis.rotation.x = 0
      const outward = Math.min(step, 12 - step) <= (z ? 1 : 3)
      model.updateMatrixWorld(true)
      const direction = new Vector3(0, 0, -1).transformDirection(axis.matrixWorld)
      for (const offset of barrel!.offsets) {
        const pivot = axis.localToWorld(new Vector3(offset / mount.scale.x, 0, 0))
        const ray = new Raycaster(pivot, direction, 0, outward ? Infinity : barrel!.length)
        expect(ray.intersectObject(shell, true).length, mount.name + ' step ' + step).toBe(0)
      }
    }
  }
})
