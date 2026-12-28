import { expect, it, vi } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { ChaseCamera } from '../../src/game/rendering/chase-camera'
import { renderWaterSplashes } from '../../src/game/rendering/weapon-effects'
import type { CombatEvent, ShipEntity } from '../../src/game/simulation/types'

function splashScene() {
  const player = createInitialState('destroyer').entities.get('ship.player') as ShipEntity
  const chase = new ChaseCamera()
  chase.follow({ ...player, angle: 0 }, 0, 1280, 720, 1)
  const ellipse = vi.fn(), lineTo = vi.fn()
  const ctx = {
    canvas: { width: 1280, height: 720 }, globalAlpha: 1,
    save() {}, restore() {}, translate() {}, moveTo() {}, beginPath() {}, stroke() {}, ellipse, lineTo,
  } as unknown as CanvasRenderingContext2D
  const view = { ctx, chase, project: chase.project.bind(chase), iso: { scale: 1, tiltFactor: .5 } }
  const miss: CombatEvent = {
    tick: 0, type: 'weapon.missed', weaponId: 'weapon.gun.100mm.l30', blastRadius: 55,
    position: { x: player.pos.x + 700, y: player.pos.y + 100, z: 0 },
  }
  const render = (tick: number, event = miss) => renderWaterSplashes(view, [event], tick, [])
  return { chase, render, miss, ellipse, lineTo }
}

it('foreshortens water rings using the local sea angle and repeats the same spray on pause', () => {
  const { chase, render, miss, ellipse, lineTo } = splashScene()
  render(9)
  const [, , width, height] = ellipse.mock.calls[0]!
  expect(height / width).toBeCloseTo(chase.surfaceAt(miss.position!).tiltFactor)
  const droplets = lineTo.mock.calls.slice()
  expect(droplets.length).toBeGreaterThan(0)
  lineTo.mockClear()
  render(9)
  expect(lineTo.mock.calls).toEqual(droplets)
  lineTo.mockClear()
  render(35)
  expect(lineTo).not.toHaveBeenCalled()
  expect(ellipse).toHaveBeenCalledTimes(4)
})

it('culls spray behind the camera and preserves the delayed depth-charge eruption', () => {
  const { chase, render, miss, ellipse } = splashScene()
  render(8, { ...miss, position: { ...miss.position!, x: chase.camera.position.x - 1 } })
  const charge = { ...miss, weaponId: 'weapon.torpedo.depth' }
  render(3, charge)
  expect(ellipse).not.toHaveBeenCalled()
  render(4, charge)
  expect(ellipse).toHaveBeenCalledTimes(1)
})

it('uses the denser chase atlas without shifting the waterline or the playback frame', async () => {
  vi.resetModules()
  vi.stubGlobal('Image', class {
    src = ''
    complete = true
    get naturalWidth() { return this.src.includes('chase-water') ? 1920 : 1280 }
    decode() { return Promise.resolve() }
  })
  try {
    const { drawWaterImpact } = await import('../../src/game/rendering/water-impact')
    const { chase, miss } = splashScene()
    const pos = miss.position!
    const [x, y] = chase.project(pos.x, pos.y)
    const { scale, tiltFactor: tilt } = chase.surfaceAt(pos)
    const drawImage = vi.fn()
    const ctx = {
      drawImage, save() {}, restore() {}, translate() {}, transform() {}, beginPath() {}, stroke() {}, ellipse() {},
    } as unknown as CanvasRenderingContext2D
    drawWaterImpact(ctx, x, y, 10, .25, 42)
    drawWaterImpact(ctx, x, y, 10, .25, 42, 'column', { chase, pos, radius: 10 / scale, tilt })
    const [tactical, rear] = drawImage.mock.calls
    expect(tactical!.slice(1, 5)).toEqual([320, 192, 160, 192])
    expect(rear!.slice(1, 5)).toEqual([480, 288, 240, 288])
    expect(rear!.slice(5)).toEqual(tactical!.slice(5))
  } finally {
    vi.unstubAllGlobals()
    vi.resetModules()
  }
})
