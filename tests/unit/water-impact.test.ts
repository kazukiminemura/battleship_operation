import { expect, it, vi } from 'vitest'

it('rejects delayed or expired frames and leaves a second ripple after the Blender plume falls', async () => {
  vi.stubGlobal('Image', class {
    complete = true
    naturalWidth = 1280
    decode() { return Promise.resolve() }
  })
  try {
    const { drawWaterImpact } = await import('../../src/game/rendering/water-impact')
    const ellipse = vi.fn()
    const drawImage = vi.fn()
    const ctx = { ellipse, drawImage, save() {}, restore() {}, translate() {}, transform() {},
      beginPath() {}, stroke() {}, globalAlpha: 1 } as unknown as CanvasRenderingContext2D
    const draw = (t: number, kind: 'column' | 'fan' | 'spray' = 'column') => drawWaterImpact(ctx, 0, 0, 20, t, 7, kind)
    draw(-.1)
    draw(1)
    expect(ellipse).not.toHaveBeenCalled()
    draw(.25)
    expect(drawImage.mock.calls[0]?.slice(1, 5)).toEqual([320, 192, 160, 192])
    expect(ellipse).toHaveBeenCalledTimes(1)
    draw(.9)
    expect(ellipse).toHaveBeenCalledTimes(3)
    expect(drawImage).toHaveBeenCalledTimes(1)
    draw(.25, 'fan')
    draw(.25, 'spray')
    const [column, fan, spray] = drawImage.mock.calls
    expect(fan![7]).toBeGreaterThan(column![7])
    expect(fan![8]).toBeLessThan(column![8])
    expect(spray![7]).toBeLessThan(column![7])
  } finally {
    vi.unstubAllGlobals()
  }
})
