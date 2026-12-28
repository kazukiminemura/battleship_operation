import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { stepCollisions } from '../../src/game/simulation/movement'
import { contactEnvelope, shipContact } from '../../src/game/simulation/ship-contact'
import type { ShipEntity } from '../../src/game/simulation/types'

it.each([0, Math.PI / 2])('checks new contacts after a 300-ship formation pushes a hull at %f radians', angle => {
  const state = createInitialState('destroyer')
  const hull = state.entities.get('ship.player') as ShipEntity
  const { length, beam, diagonal } = contactEnvelope(hull)
  const dx = Math.cos(angle), dy = Math.sin(angle)
  const ship = (id: string, offset: number, speed: number): ShipEntity => ({
    ...hull, id, angle, speed, team: id === 'a' ? 'player' : 'enemy',
    pos: { x: 10000 + offset * dx, y: 10000 + offset * dy, z: 0 },
    vel: { x: speed * dx, y: speed * dy, z: 0 },
  })
  const a = ship('a', 0, 0)
  const b = ship('b', length - beam * .8, -3)
  const c = ship('c', -diagonal - 1, 3)
  expect(shipContact(a, c)).toBeUndefined()
  const fleet = [a, b, c]
  for (let i = 0; i < 297; i++) {
    fleet.push({ ...ship('d' + i, 0, 0), pos: { x: 30000 + i % 20 * 900, y: 30000 + Math.floor(i / 20) * 900, z: 0 } })
  }
  const next = stepCollisions({ ...state, mapObstacles: [], entities: new Map(fleet.reverse().map(s => [s.id, s])) })
  expect(next.impactPairs).toEqual([['a', 'b'], ['a', 'c']])
  expect(next.eventLog.filter(e => e.type === 'ship.collision')).toHaveLength(4)
  expect(stepCollisions({ ...next, eventLog: [] }).eventLog).toEqual([])
})
