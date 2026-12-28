import { expect, it, vi } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { ChaseCamera } from '../../src/game/rendering/chase-camera'
import { drawTorpedoWake, drawTubeSpray } from '../../src/game/rendering/chase-wake'
import type { ProjectileEntity, ShipEntity } from '../../src/game/simulation/types'

vi.mock('../../src/game/rendering/chase-art', () => ({
  chaseArt: () => ({ wake: { complete: true, naturalWidth: 768 } }),
  moonlitSheet: () => 'night',
}))

function scene() {
  const ship = createInitialState('destroyer').entities.get('ship.player') as ShipEntity
  const chase = new ChaseCamera()
  chase.follow({ ...ship, angle: 0 }, 0, 1280, 720, 1)
  const pos = { ...ship.pos, x: ship.pos.x + 260, y: ship.pos.y + 230 }
  const torpedo = { pos, vel: { x: 6, y: 8, z: 0 } } as ProjectileEntity
  const drawImage = vi.fn(), transform = vi.fn(), lineTo = vi.fn()
  const ctx = {
    canvas: { width: 1280, height: 720 }, createLinearGradient: () => ({ addColorStop() {} }),
    save() {}, restore() {}, beginPath() {}, moveTo() {}, stroke() {}, lineTo, transform, drawImage,
  } as unknown as CanvasRenderingContext2D
  return { ship, chase, ctx, torpedo, pos, drawImage, transform, lineTo }
}

it('places two breaking crests around the travelled path and holds them still on pause', () => {
  const { chase, ctx, torpedo, pos, drawImage, transform, lineTo } = scene()
  const draw = () => drawTorpedoWake(ctx, chase, torpedo, 18, false, false)
  draw()
  expect(lineTo.mock.calls[0]).toEqual(chase.project(pos.x - 108, pos.y - 144))
  expect(drawImage.mock.calls.slice(0, 3).map(call => call[1])).toEqual([384, 192, 384])
  const placement = transform.mock.calls.slice()
  const [left, centre, right] = placement.map(args => args[4])
  expect((left - centre) * (right - centre)).toBeLessThan(0)
  transform.mockClear()
  draw()
  expect(transform.mock.calls).toEqual(placement)
})

it('does not extend the wake before firing or behind the camera and limits the tube splash to launch', () => {
  const { chase, ctx, torpedo, pos, drawImage, lineTo } = scene()
  drawTorpedoWake(ctx, chase, torpedo, 0, false, false)
  const aft = { ...pos, x: chase.camera.position.x - 10 }
  drawTorpedoWake(ctx, chase, { ...torpedo, pos: aft }, 18, false, false)
  drawTubeSpray(ctx, chase, aft, pos, 4, true)
  drawTubeSpray(ctx, chase, pos, undefined, 12, true)
  expect(drawImage).not.toHaveBeenCalled()
  expect(lineTo).not.toHaveBeenCalled()
  drawTubeSpray(ctx, chase, pos, undefined, 4, true)
  expect(drawImage.mock.calls[0]?.slice(0, 3)).toEqual(['night', 576, 0])
})
