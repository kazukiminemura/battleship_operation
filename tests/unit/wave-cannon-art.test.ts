import { EnergyImpacts } from '../../src/game/rendering/energy-impacts'
import { expect, it, vi } from 'vitest'
import { createDebugState } from '../../src/game/data/masterdata'
import { WAVE_BEAM_TICKS, WAVE_CANNON_ID } from '../../src/game/data/extended-weapons'
import { collectWaveBeams, renderWaveCannons, waveSight } from '../../src/game/rendering/wave-cannon-art'
import type { CombatEvent, ShipEntity } from '../../src/game/simulation/types'

it('keeps one continuous beam beyond the reticle until the end of the discharge', () => {
  const ship = createDebugState('battleship', undefined, 2, true).entities.get('ship.player') as ShipEntity
  const gun = ship.weapons[0]!
  gun.waveBeam = {
    startedAt: 7, endsAt: 7 + WAVE_BEAM_TICKS, aimDistance: 850,
    emitters: [{ index: 0, barrel: 0, direction: { x: 0, y: -1, z: 0 }, initialDamage: 3000, pulseDamage: 200 }],
  }
  const rays = collectWaveBeams([ship], 10)
  expect(rays).toHaveLength(1)
  const { start, end } = rays[0]!
  expect(end.y).toBeLessThan(0)
  expect(waveSight(gun, rays)?.y).toBeCloseTo(start.y - 850)
  expect(collectWaveBeams([ship], gun.waveBeam.endsAt)).toHaveLength(0)
  expect(collectWaveBeams([{ ...ship, destroyed: true }], 10)).toHaveLength(0)
})

it('draws one beam and separate impacts on two targets, with no duplicate beam from the hit log', () => {
  const translate = vi.fn(), rotate = vi.fn()
  const gradient = () => ({ addColorStop() {} })
  const ctx = {
    canvas: { width: 960, height: 540 }, translate, rotate, scale() {}, save() {}, restore() {}, beginPath() {},
    ellipse() {}, stroke() {}, closePath() {}, lineTo() {}, moveTo() {}, arc() {}, fillRect() {}, fill() {},
    createLinearGradient: gradient, createRadialGradient: gradient,
  } as unknown as CanvasRenderingContext2D
  const project = (x: number, y: number): [number, number] => [x, y]
  const view = { ctx, project, iso: { scale: 1, tiltFactor: .5 } }
  const start = { x: 80, y: 140, z: 15 }, end = { x: 900, y: 140, z: 0 }
  const hits: CombatEvent[] = [210, 680].map(x => ({
    tick: 6, weaponId: WAVE_CANNON_ID, type: 'weapon.hit', launchPosition: start, position: { x, y: 140, z: 0 },
  }))
  const impacts = new EnergyImpacts()
  renderWaveCannons(view, [], 8, true, [{ start, end, age: 8 }])
  impacts.prepare(view, hits, 8, true)
  impacts.draw(ctx, undefined, true)
  expect(rotate).toHaveBeenCalledTimes(1)
  expect(translate.mock.calls).toEqual([[80, 125], [210, 140], [680, 140]])
  translate.mockClear()
  impacts.prepare(view, hits, 12, true)
  expect(impacts.count).toBe(2)
  impacts.prepare(view, hits, 67, true)
  impacts.draw(ctx, undefined, true)
  expect(translate).not.toHaveBeenCalled()
})
