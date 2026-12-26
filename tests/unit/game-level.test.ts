import { assert, expect, it } from 'vitest'
import { applyGameLevel } from '../../src/game/campaign/game-level'
import { initialProgress, outfitFleet } from '../../src/game/campaign/progress'
import { createInitialState } from '../../src/game/data/masterdata'
import { stepAircraft } from '../../src/game/simulation/aircraft'
import { stepCoastalBattery } from '../../src/game/simulation/coastal-battery'
import { FLAGSHIP_ID } from '../../src/game/simulation/mission'
import { SeededRandom } from '../../src/game/simulation/random'
import { stepSuperweapon } from '../../src/game/simulation/superweapon'
import type { CombatState } from '../../src/game/simulation/types'
import { fireWeapon } from '../../src/game/simulation/weapons'

function ship(state: CombatState, id: string) {
  const entity = state.entities.get(id)
  assert(entity?.kind === 'ship')
  return entity
}

function shell(state: CombatState, owner: string) {
  const shot = [...state.entities.values()].find(e => e.kind === 'projectile' && e.ownerId === owner)
  assert(shot?.kind === 'projectile')
  return shot.damage
}

function salvo(state: CombatState, id: string) {
  const { angle, pos } = ship(state, id)
  const target = { x: pos.x + Math.cos(angle) * 600, y: pos.y + Math.sin(angle) * 600, z: 0 }
  return shell(fireWeapon(state, id, 'gun', target, new SeededRandom(42)), id)
}

it('keeps normal sorties unchanged and never compounds an applied level', () => {
  const initial = createInitialState()
  expect(applyGameLevel(initial, 'normal')).toBe(initial)
  const threat = applyGameLevel(initial, 'threat')
  expect(applyGameLevel(threat, 'threat')).toBe(threat)
})

it.each([
  ['easy', .65, .65, .8],
  ['normal', 1, 1, 1],
  ['threat', 1.4, 1.3, 1.15],
] as const)('scales hostile ships, shore guns and newly launched aircraft on %s', (level, hp, attack, speed) => {
  const initial = { ...createInitialState('destroyer', 10), approachRoute: 'direct' as const }
  const p = { ...initialProgress(), stage: 10, unlocked: 10, laps: 1, escorts: ['guard' as const] }
  const standard = outfitFleet(initial, p)
  const state = outfitFleet(initial, { ...p, gameLevel: level })
  for (const id of ['ship.player', 'ship.escort.1']) expect(ship(state, id)).toEqual(ship(standard, id))
  for (const id of [FLAGSHIP_ID, 'ship.enemy.destroyer.01']) {
    const base = ship(standard, id)
    const enemy = ship(state, id)
    expect(enemy.maxHp).toBe(Math.round(base.maxHp * hp))
    expect(enemy.hp).toBe(enemy.maxHp)
    expect(enemy.maxSpeed).toBeCloseTo(base.maxSpeed * speed)
    expect(salvo(state, id)).toBeCloseTo(salvo(standard, id) * attack)
  }
  const slow = stepSuperweapon({ ...state, tick: 240 })
  expect(ship(slow, FLAGSHIP_ID).maxSpeed).toBeCloseTo(1.2 * speed)
  const fast = stepSuperweapon({ ...slow, tick: 360 })
  expect(ship(fast, FLAGSHIP_ID)).toEqual(ship(state, FLAGSHIP_ID))

  const battery = state.entities.get('building.stage10.battery')
  assert(battery?.kind === 'building')
  expect(battery.hp).toBe(Math.round(100 * hp))
  expect(state.entities.get('building.stage10.airfield')).toEqual(standard.entities.get('building.stage10.airfield'))
  ship(state, 'ship.player').pos = { ...battery.pos, y: battery.pos.y + 800 }
  expect(shell(stepCoastalBattery({ ...state, tick: 90 }), battery.id)).toBeCloseTo(24 * attack)

  const carrier = outfitFleet(createInitialState('destroyer', 50), { ...p, stage: 50, unlocked: 50, gameLevel: level })
  const launched = stepAircraft(stepSuperweapon({ ...carrier, tick: 90 }))
  const planes = [...launched.entities.values()].filter(e => e.kind === 'aircraft')
  expect(planes.map(e => e.hp)).toEqual(Array(3).fill(Math.round(28 * hp)))
  const plane = planes.find(e => e.airframe === 'bomber')
  assert(plane)
  const player = ship(launched, 'ship.player')
  plane.phase = 'attack'
  plane.pos = { ...player.pos, x: player.pos.x - 100, z: 150 }
  const next = stepAircraft({ ...launched, tick: 91 })
  const returning = next.entities.get(plane.id)
  assert(returning?.kind === 'aircraft')
  expect(Math.hypot(returning.vel.x, returning.vel.y)).toBeCloseTo(8 * speed)
  expect(shell(next, plane.id)).toBeCloseTo(22 * attack)
})
