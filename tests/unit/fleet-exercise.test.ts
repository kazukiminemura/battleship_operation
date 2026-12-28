import { expect, it } from 'vitest'
import { specialistClasses } from '../../src/game/data/enemy-classes'
import { createDebugState } from '../../src/game/data/masterdata'
import { HAYATE_ID } from '../../src/game/data/hayate'
import { isShip } from '../../src/game/simulation/types'
import { hullTouchesLand } from '../../src/game/simulation/shore-contact'
import { shipContact } from '../../src/game/simulation/ship-contact'

it.each([['battleship', undefined], ['destroyer', HAYATE_ID]] as const)(
  'places 300 independent ships on water for the %s exercise', (type, template) => {
    const state = createDebugState(type, template, 300)
    const ships = [...state.entities.values()].filter(isShip)
    expect(ships).toHaveLength(300)
    for (const entry of specialistClasses) {
      const ship = ships.find(s => s.templateId === entry.templateId)
      expect(ship?.armor).toBe(entry.template.armor + 12)
      expect(ship?.detectionRange).toBe(Math.round(entry.template.detectionRange * 1.3))
    }
    expect(ships.filter(s => s.team === 'enemy')).toHaveLength(299)
    for (const [i, ship] of ships.entries()) {
      expect(hullTouchesLand(ship, ship.pos.x, ship.pos.y, state.mapObstacles)).toBe(false)
      expect(ships.slice(0, i).find(other => shipContact(ship, other))).toBeUndefined()
    }
    const retry = createDebugState(type, template, 300)
    expect([...retry.entities.values()].filter(isShip).map(s => s.pos)).toEqual(ships.map(s => s.pos))
  })

it.each([[undefined, 129], [1, 2], [50, 50], [299, 299], [301, 300]])(
  'resolves requested fleet size %s to %i ships', (size, expected) => {
    const state = createDebugState('battleship', undefined, size)
    expect([...state.entities.values()].filter(isShip)).toHaveLength(expected)
    expect(state.entities.has('ship.debug.enemy.boss.dreadnought')).toBe(true)
  })
