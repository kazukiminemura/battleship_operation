import { describe, expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { CONTACT_PERSIST_TICKS, stepDetection } from '../../src/game/simulation/detection'
import { FLAGSHIP_ID } from '../../src/game/simulation/mission'
import type { ShipEntity } from '../../src/game/simulation/types'
import { directionLabel, enemyNavigation } from '../../src/game/ui/enemy-navigation'

describe('battle navigation', () => {
  it('uses the camera projection and only reveals the boss on detection', () => {
    const state = createInitialState('destroyer', 10)
    const player = state.entities.get('ship.player') as ShipEntity
    const boss = state.entities.get(FLAGSHIP_ID) as ShipEntity
    expect(enemyNavigation(state, player).boss).toBeUndefined()
    boss.pos = { ...player.pos, x: player.pos.x + 1200 }
    const detected = stepDetection(state)
    const target = enemyNavigation(detected, player).boss!
    expect(directionLabel(player, target, (x, y) => [x - y, (x + y) / 2])).toBe('↘　1.2km')
    boss.destroyed = true
    expect(enemyNavigation(detected, player).boss).toBeUndefined()
  })

  it('identifies the class and grade of the nearest detected enemy', () => {
    const state = createInitialState('destroyer', 4)
    const player = state.entities.get('ship.player') as ShipEntity
    const boat = [...state.entities.values()].find(e => e.kind === 'ship' && e.templateId === 'hull.enemy.torpedo-boat') as ShipEntity
    boat.pos = { ...player.pos, x: player.pos.x + 120 }
    expect(enemyNavigation(stepDetection(state), player).nearest?.label).toBe('水雷艇 原型')
  })

  it('prefers live contacts, then uses only the last fix until expiry', () => {
    const start = createInitialState()
    const player = start.entities.get('ship.player') as ShipEntity
    let distance = 500
    for (const e of start.entities.values()) {
      if (e.kind === 'ship' && e.team === 'enemy') {
        e.pos = { ...player.pos, x: player.pos.x + distance }
        distance += 500
      }
    }
    const state = stepDetection(start)
    const first = enemyNavigation(state, player).nearest!
    const ship = [...state.entities.values()].find(e => e.kind === 'ship' && e.pos === first.pos) as ShipEntity
    state.detectedByPlayer.delete(ship.id)
    ship.pos = { ...player.pos }
    expect(enemyNavigation(state, player).nearest?.lost).toBe(false)
    state.detectedByPlayer.clear()
    expect(enemyNavigation(state, player).nearest).toEqual({ ...first, lost: true })
    state.tick += CONTACT_PERSIST_TICKS + 1
    expect(enemyNavigation(state, player).contacts).toHaveLength(0)
  })
})
