import { expect, it } from 'vitest'
import { createDebugState, STATIC_DATA } from '../../src/game/data/masterdata'
import { withTurretGeometry } from '../../src/game/rendering/turret-geometry'
import { combatStep } from '../../src/game/simulation/combat'
import { generateAutoFireCommands } from '../../src/game/simulation/player-auto-commands'
import { createRngStreams } from '../../src/game/simulation/random'
import type { ShipEntity } from '../../src/game/simulation/types'

function encounter(distances: number[]) {
  const state = createDebugState('battleship')
  const ship = state.entities.get('ship.player') as ShipEntity
  const template = [...state.entities.values()].find(e => e.kind === 'ship' && e.team === 'enemy') as ShipEntity
  state.entities.clear()
  ship.pos = { x: 6000, y: 6000, z: 0 }
  // A broadside gives all three mounts a clear sector for target allocation.
  ship.angle = Math.PI / 2
  ship.autoPilot = false
  ship.weapons = ship.weapons.slice(0, 3).map(w => ({ ...w, autoFire: true }))
  state.entities.set(ship.id, ship)
  const enemies = distances.map((d, i) => {
    const e = { ...template, id: 'enemy.' + i, pos: { ...ship.pos, x: ship.pos.x + d }, vel: { x: 0, y: 0, z: 0 } }
    state.entities.set(e.id, e)
    state.detectedByPlayer.add(e.id)
    return e
  })
  return { state, ship, enemies }
}

it('uses three separate targets on the same tick, reserving close targets for shorter ranges', () => {
  const { state, ship, enemies } = encounter([900, 2800, 3800])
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
