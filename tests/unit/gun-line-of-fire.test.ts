import { describe, expect, it } from 'vitest'
import { createInitialState, type WeaponTemplate } from '../../src/game/data/masterdata'
import { withTurretGeometry } from '../../src/game/rendering/turret-geometry'
import { SeededRandom } from '../../src/game/simulation/random'
import type { ShipEntity } from '../../src/game/simulation/types'
import { generateAutoFireCommands } from '../../src/game/simulation/player-auto-commands'
import { fireWeaponAtSlot, slotAim } from '../../src/game/simulation/weapons'
import { blockedByStructure } from '../../src/game/simulation/gun-line-of-fire'
import { combatModelScale } from '../../src/game/data/ship-dimensions'

it.each([-1, 1])('only fires the outward pair on side %i even with overlapping arcs', side => {
  const group = battery('gun', -.6)
  group.mounts = [-1, 1].map(sign => ({
    mount: { x: sign * .35, y: -.6 }, barrels: 2, instanceId: 'gun.' + sign,
    firingArc: { center: 0, width: 2 * Math.PI },
  }))
  const state = createInitialState('cruiser', 1, [group])
  const ship = state.entities.get('ship.player') as ShipEntity
  ship.angle = Math.PI / 2
  const target = { ...ship.pos, x: ship.pos.x - 900 * side }
  const fired = fireWeaponAtSlot(state, ship.id, 0, target, new SeededRandom(5))
  const shots = fired.eventLog.at(-1)!.muzzlePositions!
  expect(shots).toHaveLength(2)
  expect(shots.every(p => (ship.pos.x - p.x) * side > 0)).toBe(true)
  expect((fired.entities.get(ship.id) as ShipEntity).weapons[0]!.ammo).toBe(18)
})

it('checks a distant structure in ship coordinates, allowing shots above or beside it', () => {
  const ship = createInitialState('cruiser').entities.get('ship.player') as ShipEntity
  ship.angle = Math.PI / 2
  const scale = combatModelScale(ship.templateId)
  ship.traverse = { mounts: [], orders: [], structures: [
    { x: 2, z: 0, halfX: .3, halfZ: .25, bottom: .2, top: 1 },
  ] }
  const origin = { ...ship.pos, z: .5 * scale }
  const end = { ...origin, y: origin.y + 10 * scale }
  expect(blockedByStructure(ship, origin, end)).toBe(true)
  expect(blockedByStructure(ship, origin, { ...end, z: 6 * scale })).toBe(false)
  expect(blockedByStructure(ship, origin, { ...end, x: end.x + 5 * scale })).toBe(false)
})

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

it('blocks both player batteries behind a higher mount', () => {
  const front = battery('gun', -.72, 4)
  expect(shoot([battery('gun', -.15), front], false, 0, 0, 'ship.player').unchanged).toBe(true)
  expect(shoot([battery('secondary', -.15), front], false, 0, 0, 'ship.player').unchanged).toBe(true)
})

it('tests the pivot even if the cursor lies inside the barrel and preserves ammo on rejection', () => {
  const state = createInitialState('cruiser', 1, [battery('gun', 0)])
  const player = state.entities.get('ship.player') as ShipEntity
  player.angle = 0
  const target = { ...player.pos, x: player.pos.x - 1 }
  expect(slotAim(player, 0, target).obstruction).toBe('射角外')
  expect(fireWeaponAtSlot(state, player.id, 0, target, new SeededRandom(42))).toBe(state)
})

it('skips a nearer obstructed target and picks an open broadside', () => {
  const state = createInitialState('cruiser', 1, [battery('gun', -.15), battery('gun', -.72, 4)])
  const player = state.entities.get('ship.player') as ShipEntity
  const enemy = state.entities.get('ship.enemy.boat.01') as ShipEntity
  player.angle = 0
  player.weapons[0]!.autoFire = true
  player.weapons[1]!.autoFire = false
  const ahead = { ...player.pos, x: player.pos.x + 500 }
  const side = { ...player.pos, y: player.pos.y + 600 }
  state.entities.set(enemy.id, { ...enemy, pos: ahead })
  state.entities.set('enemy.side', { ...enemy, id: 'enemy.side', pos: side })
  state.detectedByPlayer = new Set([enemy.id, 'enemy.side'])
  state.radarLocks = new Map([[enemy.id, state.tick], ['enemy.side', state.tick]])
  expect(slotAim(player, 0, ahead).obstruction).toBe('射線遮断')
  expect(generateAutoFireCommands(state)).toMatchObject([{ value: 0, target: side }])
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
    // Keep the raised turret forward of the cruiser bridge, so only the other turret screens it.
    group.mounts = [battery('gun', -.38), battery('gun', -.72)].map((w, i) => ({
      mount: w.mount, mountHeight: 0, barrels: 2, instanceId: 'gun.' + i,
    }))
    for (const measured of [false, true]) for (const actor of ['ship.player', 'ship.escort.1']) {
      group.mounts[0]!.mountHeight = 0
      const blocked = shoot([group], measured, 0, 0, actor)
      expect(blocked.event?.salvoCount).toBe(2)
      expect(blocked.weapon.ammo).toBe(18)
      group.mounts[0]!.mountHeight = 4
      expect(shoot([group], measured, 0, 0, actor).event?.salvoCount).toBe(4)
    }
  })
})
