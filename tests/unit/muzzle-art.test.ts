import { expect, it, vi } from 'vitest'
import { launchKind, muzzleTicks, renderMuzzleBursts } from '../../src/game/rendering/muzzle-art'
import type { BattleLayer } from '../../src/game/rendering/battle-layer'
import type { CombatEvent } from '../../src/game/simulation/types'

it.each([
  ['weapon.gun.rail.ultimate', 'energy'], ['weapon.gun.particle', 'energy'],
  ['weapon.secondary.neutrino', 'energy'], ['weapon.secondary.water', 'spray'],
  ['weapon.aa.sam.cl', 'rocket'], ['weapon.aircraft.bomb', 'release'],
  ['weapon.torpedo.mine.timer', 'mine'], ['weapon.torpedo.533mm.basic', 'tube'],
  ['weapon.gun.406mm.he', 'gun'],
  ['weapon.aa.20mm.dd', 'machineGun'], ['weapon.aa.machinegun.25mm.3', 'machineGun'],
  ['weapon.aa.yamato.25mm', 'machineGun'], ['weapon.aa.yamato.127mm', 'rapid'],
  ['weapon.aa.heavy', 'rapid'],
])('uses the intended launch for %s', (id, expected) => {
  expect(launchKind(id)).toBe(expected)
})

it('ends the machine gun flash after three ticks without a smoke plume', () => {
  const fillRect = vi.fn()
  const view: BattleLayer = {
    ctx: { fillRect, translate() {}, rotate() {}, save() {}, restore() {}, beginPath() {}, ellipse() {}, fill() {} } as unknown as CanvasRenderingContext2D,
    iso: { scale: 1, tiltFactor: .5 }, project: (x, y) => [x, y],
  }
  const shot: CombatEvent = {
    type: 'weapon.fired', weaponId: 'weapon.aa.20mm.dd', tick: 0, position: { x: 0, y: 0, z: 0 },
  }
  for (const tick of [0, 1, 2, 3, 4]) renderMuzzleBursts(view, [shot], tick)
  expect(fillRect).toHaveBeenCalledTimes(3)
})

it('aligns each barrel with the projected aim point and expires the smoke', () => {
  const translate = vi.fn()
  const rotate = vi.fn()
  const view: BattleLayer = {
    ctx: { translate, rotate, save() {}, restore() {}, beginPath() {}, ellipse() {}, fill() {} } as unknown as CanvasRenderingContext2D,
    iso: { scale: 2, tiltFactor: .5 }, project: (x, y) => [2 * x, y],
  }
  const events: CombatEvent[] = [{
    type: 'weapon.fired', weaponId: 'weapon.gun.406mm.he', tick: 10,
    position: { x: 0, y: 0, z: 0 }, targetPosition: { x: 10, y: 20, z: 0 },
    muzzlePositions: [{ x: 0, y: 0, z: 2 }, { x: 10, y: 0, z: 3 }],
  }]
  for (const tick of [9, 10 + muzzleTicks - 1, 10 + muzzleTicks]) renderMuzzleBursts(view, events, tick)
  expect(translate.mock.calls).toEqual([[0, -4], [20, -6]])
  expect(rotate.mock.calls).toEqual([[Math.PI / 4], [Math.PI / 2]])
})
