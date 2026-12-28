import { expect, it, vi } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import type { ShipEntity } from '../../src/game/simulation/types'
import { ChaseCamera } from '../../src/game/rendering/chase-camera'
import { drawChaseGunfire } from '../../src/game/rendering/chase-gunfire'

function fixture() {
  const ship = createInitialState('battleship').entities.get('ship.player') as ShipEntity
  const chase = new ChaseCamera()
  chase.follow({ ...ship, angle: 0 }, 0, 1280, 720, 1)
  const pos = { ...ship.pos, z: 18 }
  const drawImage = vi.fn(), translate = vi.fn(), rotate = vi.fn()
  const ctx = {
    canvas: { width: 1280, height: 720 }, save() {}, restore() {}, scale() {}, translate, rotate, drawImage, fillRect() {},
    createRadialGradient: () => ({ addColorStop() {} }),
  } as unknown as CanvasRenderingContext2D
  const sheets = { flash: {} as HTMLImageElement, smoke: { height: 192 } as HTMLImageElement }
  const draw = (age: number, mm = 460, bearing = 0) => drawChaseGunfire(ctx, chase, sheets,
    pos, { x: Math.cos(bearing), y: Math.sin(bearing), z: .1 }, undefined, mm, age, 0)
  return { chase, pos, draw, drawImage, translate, rotate, sheets }
}

it('anchors the flash at the elevated muzzle and foreshortens forward shots', () => {
  const { chase, pos, draw, translate, rotate, drawImage } = fixture()
  draw(0)
  expect(translate.mock.calls[0]).toEqual(chase.project(pos.x, pos.y, pos.z))
  expect(rotate.mock.calls[0]![0]).toBeCloseTo(-Math.PI / 2)
  const forward = drawImage.mock.calls[0]!
  drawImage.mockClear()
  draw(0, 460, Math.PI / 2)
  const broadside = drawImage.mock.calls[0]!
  expect(forward[7]).toBeLessThan(broadside[7])
  expect(forward[8]).toBe(broadside[8])
})

it('lets large guns leave lingering smoke after the flash and light gun smoke have cleared', () => {
  const { draw, drawImage, sheets } = fixture()
  draw(32, 100)
  draw(48, 460)
  expect(drawImage).not.toHaveBeenCalled()
  draw(32, 460)
  expect(drawImage).toHaveBeenCalled()
  expect(drawImage.mock.calls.every(([sheet]) => sheet === sheets.smoke)).toBe(true)
})
