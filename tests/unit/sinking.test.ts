import { Group, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { visibleScene } from '../../src/game/rendering/visible-scene'
import { setShipScreenPose, sinkShipPose } from '../../src/game/rendering/ship-projection'
import { sinkingTicks } from '../../src/game/rendering/sinking'
import type { BattleLayer } from '../../src/game/rendering/battle-layer'

const view: BattleLayer = {
  ctx: { canvas: { width: 800, height: 600 } } as CanvasRenderingContext2D,
  project: () => [400, 300], iso: { scale: .3, tiltFactor: .5 },
}

it('shows the destroyed hull only during submersion without reviving its wake or HUD', () => {
  const state = createInitialState()
  const ship = state.entities.get('ship.player')
  if (ship?.kind !== 'ship') throw new Error('missing flagship')
  ship.destroyed = true
  state.entities = new Map([[ship.id, ship]])
  const frame = (age: number) => visibleScene(view, [{
    type: 'entity.destroyed', tick: 10, targetId: ship.id, position: ship.pos,
  }], { ...state, tick: 10 + age })
  expect(frame(-1).sinking.size).toBe(0)
  expect(frame(0).sinking.get(ship)).toBe(0)
  expect(frame(32).ships).toHaveLength(0)
  expect(frame(32).sinking.get(ship)).toBe(.5)
  expect(frame(sinkingTicks).sinking.size).toBe(0)
  ship.templateId = 'hull.enemy.submarine'
  state.entryPath = []
  state.engagementTick = -240
  expect(frame(0).sinking.size).toBe(0)
})

it('the sea hides the stern before the bow, independent of heading', () => {
  for (const angle of [0, 1.4, Math.PI]) {
    const group = new Group()
    const depth = (x: number) => new Vector3(x, 0, 0).applyMatrix4(group.matrix).z
    const pose = (t: number) => {
      setShipScreenPose(group, { pos: { x: 0, y: 0, z: 0 }, angle },
        (x, y) => [x - y, .6 * (x + y)], 1, 800, 600)
      sinkShipPose(group, 100, -40, t)
    }
    pose(.5)
    expect(depth(-50)).toBeLessThan(-40)
    expect(depth(50)).toBeGreaterThan(-40)
    pose(1)
    expect(depth(50)).toBeLessThan(-40)
  }
})
