import { describe, expect, it } from 'vitest'
import { createInitialState, type WeaponTemplate } from '../../src/game/data/masterdata'
import { withTurretGeometry } from '../../src/game/rendering/turret-geometry'
import { SeededRandom } from '../../src/game/simulation/random'
import type { ShipEntity } from '../../src/game/simulation/types'
import { fireWeaponAtSlot } from '../../src/game/simulation/weapons'

function battery(type: 'gun' | 'secondary', y: number, mountHeight = 0, x = 0): WeaponTemplate {
  const id = type === 'gun' ? 'weapon.gun.203mm' : 'weapon.secondary.127mm.twin'
  return { type, id, ammo: 20, barrels: 2, mount: { x, y }, mountHeight }
}

function shoot(loadout: WeaponTemplate[], measured = false, side = 0, heading = 0, actor = 'ship.escort.1') {
  const initial = createInitialState('cruiser', 1, loadout)
  const state = measured ? withTurretGeometry(initial) : initial
  const ship = { ...state.entities.get('ship.player') as ShipEntity, id: actor }
  state.entities.set(actor, ship)
  ship.angle = heading
  const target = {
    x: ship.pos.x + Math.cos(heading + side) * 600,
    y: ship.pos.y + Math.sin(heading + side) * 600, z: 0,
  }
  const result = fireWeaponAtSlot(state, ship.id, 0, target, new SeededRandom(123))
  const after = result.entities.get(ship.id) as ShipEntity
  return { event: result.eventLog.find(e => e.type === 'weapon.fired'), weapon: after.weapons[0]!, unchanged: state === result }
}

it('fires the player main gun immediately past a higher mount but keeps secondary clearance', () => {
  const front = battery('gun', -.72, 4)
  expect(shoot([battery('gun', -.15), front], false, 0, 0, 'ship.player').event?.salvoCount).toBe(2)
  expect(shoot([battery('secondary', -.15), front], false, 0, 0, 'ship.player').unchanged).toBe(true)
})

describe('escort forward and aft gun clearance', () => {
  for (const type of ['gun', 'secondary'] as const) {
    it(type + ' cannot fire through an equal or higher turret across slots', () => {
      const other = type === 'gun' ? 'secondary' : 'gun'
      for (const height of [0, 4]) {
        const result = shoot([battery(type, -.15), battery(other, -.72, height)], false, 0, 1.2)
        expect(result.unchanged).toBe(true)
        expect(result.event).toBeUndefined()
        expect(result.weapon).toMatchObject({ ammo: 20, cooldownTick: 0 })
      }
    })

    it(type + ' checks astern from the firing pivot', () => {
      const aft = battery(type, .72)
      expect(shoot([battery(type, .60), aft], false, Math.PI).unchanged).toBe(true)
      expect(shoot([battery(type, .60, 2), aft], false, Math.PI).event?.salvoCount).toBe(2)
    })

    it(type + ' can fire over a lower mount, past a lateral offset, or to the side', () => {
      const front = battery(type, -.72)
      expect(shoot([battery(type, -.15, 2), front]).event?.salvoCount).toBe(2)
      expect(shoot([battery(type, -.15), battery(type, -.72, 0, .7)]).event?.salvoCount).toBe(2)
      expect(shoot([battery(type, -.15), front], false, Math.PI / 2).event?.salvoCount).toBe(2)
    })
  }

  it('checks actual hull geometry and spends only the unobstructed barrels in a grouped salvo', () => {
    const group = battery('gun', -.15)
    group.mounts = [battery('gun', -.15), battery('gun', -.72)].map((w, i) => ({
      mount: w.mount, mountHeight: 0, barrels: 2, instanceId: 'gun.' + i,
    }))
    for (const measured of [false, true]) {
      group.mounts[0]!.mountHeight = 0
      const blocked = shoot([group], measured)
      expect(blocked.event?.salvoCount).toBe(2)
      expect(blocked.weapon.ammo).toBe(18)
      group.mounts[0]!.mountHeight = 4
      expect(shoot([group], measured).event?.salvoCount).toBe(4)
    }
  })
})
