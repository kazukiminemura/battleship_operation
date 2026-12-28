import { expect, it, vi } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { ChaseCamera } from '../../src/game/rendering/chase-camera'
import { visibleRay } from '../../src/game/rendering/chase-energy'
import { drawEnergyTrace, pulseTravelTicks, renderEnergyImpacts } from '../../src/game/rendering/energy-traces'
import { renderWaterSplashes } from '../../src/game/rendering/weapon-effects'
import type { CombatEvent, ShipEntity } from '../../src/game/simulation/types'

function scene() {
  const translate = vi.fn(), moveTo = vi.fn()
  const gradient = () => ({ addColorStop() {} })
  const ctx = {
    canvas: { width: 1280, height: 720 }, translate, moveTo, save() {}, restore() {}, beginPath() {},
    ellipse() {}, lineTo() {}, fillRect() {}, stroke() {}, scale() {}, rotate() {}, fill() {},
    createRadialGradient: gradient, createLinearGradient: gradient,
  } as unknown as CanvasRenderingContext2D
  const ship = createInitialState('destroyer').entities.get('ship.player') as ShipEntity
  const chase = new ChaseCamera()
  chase.follow({ ...ship, angle: 0 }, 0, ctx.canvas.width, ctx.canvas.height, 1)
  const project = (x: number, y: number) => chase.project(x, y)
  const origin = { ...ship.pos, z: 26 }
  const end = { x: ship.pos.x + 1000, y: ship.pos.y + 600, z: 0 }
  return { chase, project, origin, end, ctx, translate, moveTo }
}

it('starts an optical pulse at its own barrel and follows its height to the contact', () => {
  const { chase, project, origin, end, ctx, translate, moveTo } = scene()
  const point = { ...origin, z: 0 }
  const weaponId = 'weapon.gun.laser'
  const events: CombatEvent[] = [
    { type: 'weapon.fired', tick: 1, weaponId, position: point, muzzlePositions: [point],
      bores: [{ origin, direction: { x: 1, y: 0, z: 0 } }] },
    { type: 'weapon.hit', tick: 2, weaponId, launchPosition: point, position: end },
  ]
  renderEnergyImpacts(ctx, project, events, 2, chase)
  const start = chase.project(origin.x, origin.y, origin.z)
  const quarter = chase.project(origin.x + 250, origin.y + 150, origin.z * .75)
  expect(translate.mock.calls).toEqual([start, quarter])
  expect(moveTo).toHaveBeenCalledWith(-Math.hypot(quarter[0] - start[0], quarter[1] - start[1]), 0)
  translate.mockClear()
  renderEnergyImpacts(ctx, project, events, 2 + pulseTravelTicks, chase)
  expect(translate.mock.calls).toEqual([project(end.x, end.y), project(end.x, end.y)])
  translate.mockClear()
  renderEnergyImpacts(ctx, project, events, 6 + pulseTravelTicks, chase)
  expect(translate).not.toHaveBeenCalled()
})

it('clips traces behind the eye and limits the wake of a moving rail slug', () => {
  const { chase, project, origin, end, ctx, translate, moveTo } = scene()
  const behind = { ...origin, x: chase.camera.position.x - 100 }
  expect(visibleRay(chase, behind, behind)).toBeUndefined()
  expect(visibleRay(chase, behind, origin)?.start).toEqual(chase.project(chase.camera.position.x, origin.y, origin.z))
  drawEnergyTrace(ctx, project, origin, end, false, 1, chase)
  expect(translate.mock.calls).toEqual([project(end.x, end.y)])
  expect(moveTo).toHaveBeenCalledWith(-165, 0)
})

it('delays sea steam until the pulse arrives and excludes land and tactical views', () => {
  const { chase, project, origin, end, ctx, translate } = scene()
  const view = { ctx, project, iso: { scale: 1, tiltFactor: .5 } }
  const miss: CombatEvent = { tick: 0, type: 'weapon.missed', weaponId: 'weapon.gun.laser',
    position: end, launchPosition: origin }
  renderWaterSplashes(view, [miss], pulseTravelTicks, [])
  renderWaterSplashes({ ...view, chase }, [miss], pulseTravelTicks - 1, [])
  renderWaterSplashes({ ...view, chase }, [miss], pulseTravelTicks,
    [{ id: 'island', x: end.x, y: end.y, rx: 60, ry: 60 }])
  expect(translate).not.toHaveBeenCalled()
  renderWaterSplashes({ ...view, chase }, [miss], pulseTravelTicks, [])
  expect(translate).toHaveBeenCalledWith(...project(end.x, end.y))
})
