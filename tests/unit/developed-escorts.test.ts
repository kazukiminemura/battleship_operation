import { expect, it } from 'vitest'
import { assignPurchasedEscort, eligibleEscorts, initialProgress, outfitFleet } from '../../src/game/campaign/progress'
import { escortShop } from '../../src/game/data/escort-projects'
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

it.each(escortShop)('$label costs one purchase per hull and deploys at the selected station', ({ id, price }) => {
  const start = { ...initialProgress(), credits: price }
  const paid = assignPurchasedEscort(start, id, 7)
  expect(paid.credits).toBe(0)
  expect(paid.escortStock?.[id]).toBe(1)
  expect(assignPurchasedEscort(paid, id, 2)).toBe(paid)
  expect(eligibleEscorts(paid, [id, id])).toEqual([id])
  const reused = assignPurchasedEscort({ ...paid, escorts: [] }, id, 7)
  expect(reused).toEqual(paid)
  const state = outfitFleet(createInitialState('destroyer', 1, []), reused)
  const ship = state.entities.get('ship.escort.8') as ShipEntity
  const loadout = {
    destroyer: ['hull.dd.elite', 'gun', 'torpedo'],
    lightCruiser: ['hull.cruiser.light', 'gun', 'torpedo'],
    cruiser: ['hull.ca.elite', 'gun', 'secondary', 'aa'],
    battleship: ['hull.bb.fast', 'gun', 'secondary', 'aa'],
  }[id]
  expect(ship.templateId).toBe(loadout[0])
  expect(new Set(ship.weapons.map(w => w.type))).toEqual(new Set(loadout.slice(1)))
})

it('charges only for additional ships and respects the rank limit before payment', () => {
  const start = { ...initialProgress(), credits: 6000 }
  const first = assignPurchasedEscort(start, 'destroyer', 0)
  const second = assignPurchasedEscort(first, 'destroyer', 1)
  expect(second.credits).toBe(5400)
  const full = assignPurchasedEscort(second, 'cruiser', 2)
  expect(assignPurchasedEscort(full, 'battleship', 3)).toBe(full)
  const swapped = assignPurchasedEscort(full, 'battleship', 1)
  expect(swapped.credits).toBe(1600)
  expect(assignPurchasedEscort(swapped, 'destroyer', 1).credits).toBe(1600)
})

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
