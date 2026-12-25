import { describe, expect, it } from 'vitest'
import { createDebugState } from '../../src/game/data/masterdata'
import { stepProjectiles } from '../../src/game/simulation/projectiles'
import { createRngStreams } from '../../src/game/simulation/random'
import type { ShipEntity } from '../../src/game/simulation/types'
import { fireWeaponAtSlot } from '../../src/game/simulation/weapons'

function rangeTest(slot: number, distance: number, targets: number[]) {
  const state = createDebugState()
  const ship = state.entities.get('ship.player') as ShipEntity
  const enemy = [...state.entities.values()].find(e => e.kind === 'ship' && e.team === 'enemy') as ShipEntity
  state.entities = new Map([[ship.id, ship]])
  const point = (range: number) => ({ ...ship.pos, y: ship.pos.y - range })
  targets.forEach((range, i) => {
    const id = 'enemy.' + i
    state.entities.set(id, { ...enemy, id, hp: 10000, maxHp: 10000, pos: point(range) })
  })
  const rng = createRngStreams(12).combat
  const fired = fireWeaponAtSlot(state, ship.id, slot, point(distance), rng)
  const step = (s: typeof state) => stepProjectiles({ ...s, eventLog: [] }, rng)
  return { fired, step, point }
}

describe('debug battleship batteries', () => {
  it('resolves a laser pulse in one tick and stops at the first ship, independent of insertion order', () => {
    const { fired, step, point } = rangeTest(1, 3000, [2300, 1050])
    const result = step(fired)
    const hits = result.eventLog.filter(e => e.type === 'weapon.hit')
    expect(hits).toHaveLength(3)
    for (const hit of hits) {
      expect(hit).toMatchObject({ targetId: 'enemy.1', weaponId: 'weapon.gun.laser' })
      expect(hit.launchPosition).toBeDefined()
      expect(hit.position!.y).toBeCloseTo(point(1050).y, 1)
    }
    expect(step(result).eventLog).toEqual([])
  })

  it.each([0, 1])('stops at the selected endpoint and caps distant shots at maximum range (slot %i)', slot => {
    const { fired, step, point } = rangeTest(slot, 750, [840])
    let result = step(fired)
    for (let i = 0; i < 4 && !result.eventLog.length; i++) result = step(result)
    expect(result.eventLog).toHaveLength(3)
    expect(result.eventLog[0]).toMatchObject({ type: 'weapon.missed', position: point(750) })
    const event = rangeTest(slot, 5000, []).fired.eventLog[0]!
    expect(event.type).toBe('weapon.fired')
    expect(Math.hypot(event.targetPosition!.x - event.position!.x, event.targetPosition!.y - event.position!.y))
      .toBeCloseTo(slot === 0 ? 4400 : 3400)
  })

  it('keeps a rail salvo in flight, then hits a ship between two tick positions', () => {
    const { fired, step } = rangeTest(0, 4100, [1050])
    let result = step(fired)
    expect(result.eventLog).toEqual([])
    for (let i = 0; i < 4 && !result.eventLog.length; i++) result = step(result)
    expect(result.metrics.hitCountByWeapon['weapon.gun.railgun']).toBe(3)
    expect(result.metrics.damageByWeapon['weapon.gun.railgun']).toBeGreaterThan(0)
  })
})
