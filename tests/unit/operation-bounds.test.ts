import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { operationBounds, projectedRadii } from '../../src/game/rendering/operation-bounds'
import { FLAGSHIP_ID } from '../../src/game/simulation/mission'
import { prepareOperation, stepOperation, requiresOperation } from '../../src/game/simulation/operations'

function start(stage: number) {
  return prepareOperation({ ...createInitialState('destroyer', stage), tick: 1 }, [])
}

it('hides hostile ships on charts in every sea and unseen ships in battle', () => {
  for (let i = 1; i <= 60; i++) {
    const state = start(i)
    state.detectedByPlayer.clear()
    for (const entity of state.entities.values()) {
      if (entity.kind === 'ship' && entity.team === 'enemy') {
        expect(operationBounds(state, 'battle').some(b => b.pos === entity.pos)).toBe(false)
      }
    }
    state.detectedByPlayer = new Set(state.entities.keys())
    const enemies = new Set([...state.entities.values()].flatMap(e =>
      e.kind === 'ship' && e.team === 'enemy' ? [e.pos] : []))
    for (const surface of ['briefing', 'map'] as const) {
      expect(operationBounds(state, surface).some(m => enemies.has(m.pos)), surface + ' stage ' + i).toBe(false)
    }
    if (state.flagshipGoal) {
      expect(operationBounds(state, 'battle')).toMatchObject([{ label: '旗艦' }])
      state.detectedByPlayer.delete(FLAGSHIP_ID)
      expect(operationBounds(state, 'battle')).toEqual([])
    }
  }
})

it('gates the retreat circle on the second sinking and clears destroyed targets', () => {
  const state = start(7)
  expect(operationBounds(state, 'battle').some(m => m.radius)).toBe(false)
  const enemies = [...state.entities.values()].filter(e => e.kind === 'ship' && e.team === 'enemy')
  for (const ship of enemies.slice(0, 2)) if (ship.kind === 'ship') ship.destroyed = true
  expect(operationBounds(stepOperation(state), 'map')).toMatchObject([{ radius: 500 }])
  const siege = start(17)
  expect(operationBounds(siege, 'map')).toHaveLength(2)
  const command = siege.entities.get('building.stage17.command')
  if (command?.kind !== 'building') throw new Error('command')
  command.destroyed = true
  expect(operationBounds(stepOperation(siege), 'map')).toMatchObject([{ label: '飛行場' }])
})

it('shows both operation and recovery areas and removes expired bonus markers', () => {
  const state = start(9)
  state.bonus = { kind: 'recover', status: 'active', target: { x: 50, y: 60, z: 0 },
    deadline: 500, reward: 450, progress: 0, required: 1, initialKills: 0 }
  expect(operationBounds(state, 'battle')).toMatchObject([{ radius: 900 }, { radius: 650, bonus: true }])
  state.bonus.status = 'expired'
  expect(operationBounds(state, 'radar')).toMatchObject([{ radius: 900 }])
  expect(operationBounds(start(6), 'map')).toMatchObject([{ radius: 450 }])
  state.missionResult = 'completed'
  expect(operationBounds(state, 'battle')).toEqual([])
})

it('matches physical distances on north-up and isometric charts at different zooms', () => {
  const pos = { x: 900, y: 5000, z: 0 }
  expect(projectedRadii((x, y) => [x / 10, y / 10], pos, 450)).toEqual([45, 45])
  for (const scale of [.1, .25]) {
    const [rx, ry] = projectedRadii((x, y) => [50 + (x - y) * scale, 500 + (x + y) * scale * .6], pos, 900)
    expect(rx).toBeCloseTo(Math.SQRT2 * 900 * scale)
    expect(ry).toBeCloseTo(rx * .6)
  }
})

it('marks each sinking target once, including escorts on boss stages and alternate victory routes', () => {
  for (let stage = 1; stage <= 60; stage++) {
    const state = start(stage)
    const ships = [...state.entities.values()].filter(e => e.kind === 'ship' && e.team === 'enemy'
      && (!state.flagshipGoal || e.id === FLAGSHIP_ID))
    state.detectedByPlayer = new Set(ships.map(ship => ship.id))
    if (requiresOperation(stage) && state.operation?.kind !== 'withdraw') {
      expect(operationBounds(state, 'battle').some(m => m.label === '撃沈目標')).toBe(false)
      continue
    }
    for (const surface of ['battle', 'radar'] as const) {
      const marks = operationBounds(state, surface, state.detectedByPlayer)
      for (const ship of ships) {
        if (ship.kind !== 'ship') continue
        const escort = (stage === 3 && ship.templateId === 'hull.enemy.destroyer.basic') ||
          (stage === 4 && ship.templateId !== 'hull.enemy.submarine')
        expect(marks.filter(mark => mark.pos === ship.pos), stage + ':' + surface).toHaveLength(escort ? 0 : 1)
      }
    }
  }
})

it('marks all intercept candidates and drops sunk, unseen and unswept ships', () => {
  const state = start(21)
  const ships = [...state.entities.values()].filter(e => e.kind === 'ship' && e.team === 'enemy')
  const [first, second] = ships
  if (first?.kind !== 'ship' || second?.kind !== 'ship') throw new Error('Missing fleet')
  state.detectedByPlayer = new Set(ships.map(s => s.id))
  state.bonus = { kind: 'intercept', status: 'active', deadline: 900, progress: 0, required: 3, reward: 750, initialKills: 0 }
  expect(operationBounds(state, 'battle')).toHaveLength(ships.length)
  expect(operationBounds(state, 'radar', new Set([first.id]))).toMatchObject([{ pos: first.pos }])
  first.destroyed = true
  state.detectedByPlayer.delete(second.id)
  expect(operationBounds(state, 'map')).toEqual([])
  expect(operationBounds(state, 'battle')).toHaveLength(ships.length - 2)
  state.bonus.status = 'complete'
  expect(operationBounds(state, 'battle').every(mark => mark.label === '旗艦')).toBe(true)
})
