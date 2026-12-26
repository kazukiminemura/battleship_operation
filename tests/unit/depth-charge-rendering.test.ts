import { Box3, Group, Vector3 } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { MODEL_UNITS_PER_METRE } from '../../src/game/data/ship-dimensions'
import { addWeapon, shipFrame } from '../../src/game/rendering/weapon-model'
import { drawChargeRadius } from '../../src/game/rendering/depth-charge-art'
import { renderShipExplosions } from '../../src/game/rendering/effects-renderer'
import { projectileVisualPoint } from '../../src/game/rendering/projectile-renderer'
import { depthChargeRadius } from '../../src/game/simulation/depth-charge'
import type { ProjectileEntity } from '../../src/game/simulation/types'

describe('depth charges', () => {
  it.each([
    ['weapon.torpedo.depth', 2.75, 1.8],
    ['weapon.torpedo.depth.ii', 2.75, 1.8],
    ['weapon.torpedo.asw.depth', 3.5, 2.2],
  ] as const)('uses matching metre dimensions for %s in the designer and at sea', (id, length, beam) => {
    const frame = shipFrame(HULL_CATALOG.find(h => h.shipType === 'destroyer')!)
    for (const rotation of [undefined, 180]) {
      const ship = new Group()
      addWeapon(ship, { id, name: id, type: 'torpedo', mount: { x: 0, y: .8 }, rotation, selected: false }, frame)
      const size = new Box3().setFromObject(ship, true).getSize(new Vector3()).divideScalar(MODEL_UNITS_PER_METRE)
      expect(size.x).toBeCloseTo(length)
      expect(size.z).toBeCloseTo(beam)
    }
  })

  it('projects the launch arc and descent without altering the horizontal endpoint', () => {
    const shot: ProjectileEntity = {
      id: 'charge', ownerId: 'ship.player', kind: 'projectile', weaponType: 'torpedo', weaponId: 'weapon.torpedo.depth',
      pos: { x: 0, y: 0, z: 0 }, vel: { x: 10, y: 0, z: 0 }, initialLifetime: 60, lifetime: 60,
      maxHeight: 0, damage: 150, destroyed: false,
    }
    const at = (p: number) => projectileVisualPoint({ scale: 1 }, (x, y) => [x, y], shot, p)
    const apex = at(.4).heightPx
    expect(apex).toBeGreaterThan(0)
    expect(at(.8).heightPx).toBe(0)
    expect(at(1).heightPx).toBeLessThan(0)
    expect(at(1).hx).toBe(600)
    shot.weaponId = 'weapon.torpedo.asw.depth'
    expect(at(.4).heightPx).toBeGreaterThan(apex)
    shot.weaponId = 'weapon.torpedo.533mm.basic'
    expect(at(.4).heightPx).toBe(0)
  })

  it('matches the projected shockwave to the aiming footprint', () => {
    const arc = vi.fn(), ellipse = vi.fn()
    const ctx = new Proxy({ arc, ellipse, createRadialGradient: () => ({ addColorStop() {} }) },
      { get: (obj, key) => Reflect.get(obj, key) ?? (() => {}) }) as unknown as CanvasRenderingContext2D
    const iso = { scale: .25, tiltFactor: .6 }
    const weaponId = 'weapon.torpedo.depth.ii'
    const blastRadius = depthChargeRadius(weaponId)
    drawChargeRadius(ctx, iso, 0, 0, blastRadius)
    const radius = blastRadius * Math.SQRT2 * iso.scale
    expect(ellipse.mock.calls[0]!.slice(2, 4)).toEqual([radius, radius * iso.tiltFactor])
    renderShipExplosions(ctx, iso, () => [0, 0], [{ tick: 0, type: 'weapon.missed', weaponId,
      position: { x: 0, y: 0, z: 0 }, blastRadius }], 9, new Map())
    expect(arc.mock.calls[0]![2]).toBeCloseTo(radius)
  })
})
