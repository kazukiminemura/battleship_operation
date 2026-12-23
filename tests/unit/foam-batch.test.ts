import { expect, it } from 'vitest'
import { FoamBatch, FOAM_VARIANTS } from '../../src/game/rendering/foam-batch'
import { buildWakeAtlas } from '../../src/game/rendering/wake-renderer'

it('projects foam into the centred Y-up scene and keeps every patch when the fleet grows', () => {
  const batch = new FoamBatch(buildWakeAtlas())
  batch.width = 1280
  batch.height = 720
  batch.add(FOAM_VARIANTS + 1, .75, 650, 380, Math.PI / 2, 40, 12)
  for (let i = 0; i < 4096; i++) batch.add(i, .5, 200, 100, 0, 6, 3)
  batch.commit()
  const geometry = batch.mesh.geometry
  expect(geometry.instanceCount).toBe(4097)
  const info = geometry.getAttribute('patchInfo')
  expect([info.getX(0), info.getY(0), info.getZ(0), info.getW(0)]).toEqual([10, -20, 1, .75])
  const axes = geometry.getAttribute('axes')
  expect(axes.getY(0)).toBeCloseTo(-40)
  expect(axes.getZ(0)).toBeCloseTo(12)
  expect(info.getX(4096)).toBe(-440)
  batch.clear()
  batch.commit()
  expect(geometry.instanceCount).toBe(0)
  expect(batch.mesh.visible).toBe(false)
})

it('keeps transparent borders between foam textures', () => {
  const pixels = buildWakeAtlas()
  for (let tile = 0; tile < FOAM_VARIANTS; tile++) {
    const alpha = (x: number, y: number) => pixels[((tile * 64 + y) * 128 + x) * 4 + 3]!
    expect(Array.from({ length: 128 }, (_, x) => alpha(x, 0) + alpha(x, 63)).every(v => v === 0)).toBe(true)
    expect(Array.from({ length: 128 }, (_, x) => alpha(x, 32)).some(v => v > 0)).toBe(true)
  }
})
