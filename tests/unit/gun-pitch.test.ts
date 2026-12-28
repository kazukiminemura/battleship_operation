import { Box3, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { createShipVisual } from '../../src/game/rendering/combat-ship-visual'
import { batchWeaponMount } from '../../src/game/rendering/gun-pitch'
import { projectileVisualPoint } from '../../src/game/rendering/projectile-renderer'
import { updateWeaponTraverse } from '../../src/game/rendering/ship-turret-traverse'
import { withTurretGeometry } from '../../src/game/rendering/turret-geometry'
import { SeededRandom } from '../../src/game/simulation/random'
import { onTarget, trainGuns } from '../../src/game/simulation/turret-traverse'
import type { ShipEntity } from '../../src/game/simulation/types'
import { fireWeaponAtSlot } from '../../src/game/simulation/weapons'

it('elevates the whole triple mount, starts rounds on each bore and keeps the original impact', () => {
  const state = withTurretGeometry(createInitialState('battleship'))
  const ship = state.entities.get('ship.player') as ShipEntity
  ship.angle = 0
  const target = { ...ship.pos, y: ship.pos.y + 34000 }
  const fired = fireWeaponAtSlot(state, ship.id, 0, target, new SeededRandom(4))
  const trained = fired.entities.get(ship.id) as ShipEntity
  const visual = createShipVisual(trained, 1)
  const turret = trained.traverse!.mounts.find(t => t.slot === 0)!
  expect(onTarget(trained, turret, target)).toBe(true)
  expect(turret.pitch).toBeGreaterThan(.4)
  const mount = visual.weaponMounts[turret.visual]!
  const axis = mount.getObjectByName('gun-pitch')!
  const tip = new Box3().setFromObject(axis.clone(), true).min.z
  batchWeaponMount(mount)
  updateWeaponTraverse(visual.weaponMounts, trained)
  expect(axis.rotation.x).toBe(turret.pitch)
  const shots = [...fired.entities.values()].filter(e => e.kind === 'projectile')
  expect(shots.length).toBeGreaterThanOrEqual(3)
  for (const [i, p] of shots.slice(0, 3).entries()) {
    const { origin, direction } = p.bore!
    const actual = axis.localToWorld(new Vector3(turret.barrel!.offsets[i], 0, tip - axis.position.z))
    expect(actual.distanceTo(new Vector3(origin.x - ship.pos.x, origin.y - ship.pos.y, origin.z))).toBeLessThan(.01)
    const at = (t: number) => projectileVisualPoint({ scale: 1 }, (x, y) => [x, y], p, t)
    expect(at(0).heightPx).toBeCloseTo(origin.z)
    const next = at(.00001)
    expect((next.heightPx - origin.z) / Math.hypot(next.sx - origin.x, next.sy - origin.y)).toBeCloseTo(direction.z, 4)
    expect(at(1).sx).toBeCloseTo(p.pos.x + p.vel.x * p.initialLifetime)
    expect(at(1).heightPx).toBeCloseTo(0)
  }
  const near = { ...target, y: ship.pos.y + 700 }
  const next = trainGuns(fired, [], [], { actorId: ship.id, type: 'aim.slot', value: 0, target: near, tick: 1 })
  const lowered = next.state.entities.get(ship.id) as ShipEntity
  expect(lowered.traverse!.mounts[0]!.pitch).toBeLessThan(turret.pitch!)
})
