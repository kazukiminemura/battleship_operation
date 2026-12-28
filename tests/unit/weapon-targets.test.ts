import { expect, it } from 'vitest'
import { createDebugState, STATIC_DATA } from '../../src/game/data/masterdata'
import { systemRatings } from '../../src/game/data/system-ratings'
import { withTurretGeometry } from '../../src/game/rendering/turret-geometry'
import { combatStep } from '../../src/game/simulation/combat'
import { sortie } from '../../src/game/simulation/aircraft-launch'
import { stepDetection } from '../../src/game/simulation/detection'
import { generateAutoFireCommands, generateShipFireCommands } from '../../src/game/simulation/player-auto-commands'
import { createRngStreams } from '../../src/game/simulation/random'
import type { ShipEntity } from '../../src/game/simulation/types'

function encounter(distances: number[], thirdWeapon?: string) {
  const state = createDebugState('battleship')
  const ship = state.entities.get('ship.player') as ShipEntity
  const template = [...state.entities.values()].find(e => e.kind === 'ship' && e.team === 'enemy') as ShipEntity
  state.entities.clear()
  ship.pos = { x: 6000, y: 6000, z: 0 }
  // Keep targets ahead so bow-only weapons can participate in allocation.
  ship.angle = 0
  ship.autoPilot = false
  ship.systems = systemRatings([{ partId: 'part.aux.radar' }])
  ship.weapons = ship.weapons.slice(0, 3).map(w => ({ ...w, autoFire: true }))
  const third = ship.weapons[2]!
  if (thirdWeapon) third.id = thirdWeapon
  third.mounts = [{ mount: { x: .45, y: -.55 }, barrels: 1, mountHeight: 6 }]
  state.entities.set(ship.id, ship)
  const enemies = distances.map((d, i) => {
    const e = { ...template, id: 'enemy.' + i, pos: { ...ship.pos, x: ship.pos.x + d }, vel: { x: 0, y: 0, z: 0 } }
    state.entities.set(e.id, e)
    state.detectedByPlayer.add(e.id)
    return e
  })
  state.radarLocks = new Map(enemies.map(e => [e.id, state.tick]))
  return { state, ship, enemies }
}

it('withholds bow-only weapons from automatic broadside fire', () => {
  const { state, ship } = encounter([900], 'weapon.gun.laser.band0')
  ship.angle = Math.PI / 2
  expect(generateAutoFireCommands(state).map(c => c.value)).toEqual([1])
})

it('keeps nearby aircraft under fire when a detected missile is beyond the gun range', () => {
  const { state, ship, enemies } = encounter([5000])
  const aa = { ...ship.weapons[0]!, type: 'aa' as const }
  ship.weapons = ['weapon.aa.20mm.dd', 'weapon.aa.sam.cl', 'weapon.aa.chaff'].map(id => ({ ...aa, id }))
  const plane = sortie('plane', enemies[0]!.id, 0, ship.pos.x + 500, ship.pos.y, 0, 'bomber')
  state.entities.set(plane.id, plane)
  const pos = { ...ship.pos, x: ship.pos.x + 1080 }
  state.entities.set('incoming', {
    kind: 'projectile', id: 'incoming', ownerId: enemies[0]!.id, weaponType: 'missile',
    pos, vel: { x: -10, y: 0, z: 0 }, damage: 60, maxHeight: 0, lifetime: 120, initialLifetime: 120, destroyed: false,
  })
  const targets = () => generateAutoFireCommands(stepDetection(state)).map(c => c.target)
  expect(targets()).toEqual([plane.pos, pos])
  pos.x = ship.pos.x + 700
  expect(targets()).toEqual([pos, pos, pos])
})

it('concentrates flagship and escort fire on a locked boss before focus and distribution', () => {
  const { state, ship, enemies } = encounter([500, 900])
  const boss = enemies[1]!
  boss.templateId = 'hull.enemy.boss.dreadnought'
  const escort = { ...ship, id: 'ship.escort.1' }
  state.entities.set(escort.id, escort)
  for (const actor of [ship, escort]) {
    expect(generateShipFireCommands(state, actor).map(c => c.target)).toEqual([boss.pos, boss.pos, boss.pos])
  }
  state.fleetOrder = 'focus'
  expect(generateShipFireCommands(state, escort).map(c => c.target)).toEqual([boss.pos, boss.pos, boss.pos])
  const manual = { type: 'fire.slot', actorId: ship.id, tick: state.tick, value: 0, target: enemies[0]!.pos } as const
  expect(generateAutoFireCommands(state, true, [manual]).map(c => c.target)).toEqual([boss.pos, boss.pos])
})

it('falls back per weapon when the boss is unreachable, no longer locked or sunk', () => {
  const { state, enemies } = encounter([900, 3800], 'weapon.gun.laser.band0')
  const near = enemies[0]!, boss = enemies[1]!
  boss.templateId = 'hull.enemy.boss.dreadnought'
  const targets = () => generateAutoFireCommands(state).map(c => c.target)
  expect(targets()).toEqual([boss.pos, boss.pos, near.pos])
  state.radarLocks.delete(boss.id)
  expect(targets()).toEqual([near.pos, near.pos, near.pos])
  state.radarLocks.set(boss.id, state.tick)
  boss.destroyed = true
  expect(targets()).toEqual([near.pos, near.pos, near.pos])
})

it('uses three separate targets on the same tick, reserving close targets for shorter ranges', () => {
  const { state, ship, enemies } = encounter([900, 3800, 6000], 'weapon.gun.laser.band0')
  // The 2 km laser reaches only the nearest ship, the longer-range laser the first two.
  const next = combatStep(withTurretGeometry(state), [], createRngStreams(12), STATIC_DATA)
  const fired = next.eventLog.filter(e => e.type === 'weapon.fired' && e.sourceId === ship.id)
  expect(fired).toHaveLength(3)
  for (const [i, weapon] of ship.weapons.entries()) {
    expect(fired.find(e => e.weaponId === weapon.id)?.targetPosition).toEqual(enemies[2 - i]!.pos)
  }
})

it('maintains distribution across reloads and refocuses after a loss of contact or kill', () => {
  const { state, ship, enemies } = encounter([500, 700, 900])
  const targets = () => generateAutoFireCommands(state).map(c => c.target)
  expect(targets()).toEqual(enemies.map(e => e.pos))
  ship.weapons[0]!.cooldownTick = 10
  expect(targets()).toEqual([enemies[1]!.pos, enemies[2]!.pos])
  enemies[1]!.destroyed = true
  state.detectedByPlayer.delete(enemies[2]!.id)
  expect(targets()).toEqual([enemies[0]!.pos, enemies[0]!.pos])
})

it('reserves the manually aimed enemy and distributes the other slots in salvo mode', () => {
  const { state, ship, enemies } = encounter([500, 700, 900])
  for (const w of ship.weapons) w.autoFire = false
  const commands = generateAutoFireCommands(state, true, [
    { type: 'fire.slot', tick: 1, actorId: ship.id, value: 2, target: enemies[0]!.pos },
  ])
  expect(commands.map(c => c.value)).toEqual([0, 1])
  expect(commands.map(c => c.target)).toEqual([enemies[1]!.pos, enemies[2]!.pos])
})
