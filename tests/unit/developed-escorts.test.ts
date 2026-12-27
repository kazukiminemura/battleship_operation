import { expect, it } from 'vitest'
import { createInitialState, makeShipFromTemplate } from '../../src/game/data/masterdata'
import { systemRatings } from '../../src/game/data/system-ratings'
import { stepDetection } from '../../src/game/simulation/detection'
import { deployEscorts, escortCommands, escortProjects } from '../../src/game/simulation/escorts'
import type { ShipEntity } from '../../src/game/simulation/types'

const weapons = {
  'escort-1': ['gun', 'aa'],
  'escort-2': ['torpedo', 'missile'],
  'escort-3': ['secondary', 'aa'],
  'escort-4': ['gun', 'torpedo'],
  'escort-5': ['aa', 'missile'],
}

it.each(escortProjects)('$label deploys its own weapons and engages contacts', ({ id }) => {
  const state = createInitialState('destroyer', 1, [])
  const player = state.entities.get('ship.player') as ShipEntity
  state.mapObstacles = []
  state.entities.clear()
  state.entities.set(player.id, { ...player, pos: { x: 5000, y: 5000, z: 0 }, angle: 0, autoPilot: false,
    systems: systemRatings([{ partId: 'part.aux.radar' }]) })
  const fleet = deployEscorts(state, [id])
  const ship = fleet.entities.get('ship.escort.1') as ShipEntity
  expect(new Set(ship.weapons.map(w => w.type))).toEqual(new Set(weapons[id]))
  const enemy = makeShipFromTemplate({
    id: 'enemy', team: 'enemy', templateId: 'hull.destroyer.basic',
    x: ship.pos.x + 400, y: ship.pos.y, angle: Math.PI,
  })
  fleet.entities.set(enemy.id, enemy)
  fleet.radarLocks.set(enemy.id, fleet.tick)
  const commands = escortCommands(stepDetection(fleet))
  expect(commands.some(c => c.actorId === ship.id && c.type === 'fire.slot')).toBe(true)
})
