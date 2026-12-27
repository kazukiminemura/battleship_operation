import { afterEach, expect, it, vi } from 'vitest'
import { FixedTicker, TICKS_PER_SECOND } from '../../src/game/simulation/ticker'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function clock(getSpeed?: () => number, onTick?: (tick: number) => void) {
  let frame: FrameRequestCallback
  vi.spyOn(performance, 'now').mockReturnValue(0)
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frame = callback
    return 1
  })
  const ticks: number[] = []
  const renders: number[] = []
  new FixedTicker({
    getSpeed,
    onTick(tick) {
      ticks.push(tick)
      onTick?.(tick)
    },
    onRender(alpha) { renders.push(alpha) },
  }).start()
  return { ticks, renders, advance: (ms: number) => frame(ms) }
}

it.each([1, 2, 4])('runs consecutive fixed ticks at %i× and renders once per frame', rate => {
  for (const fps of [10, 30, 60]) {
    const { advance, ticks, renders } = clock(() => rate)
    for (let i = 1; i <= fps; i++) advance(i * 1000 / fps)
    expect(ticks).toEqual(Array.from({ length: TICKS_PER_SECOND * rate }, (_, i) => i))
    expect(renders).toHaveLength(fps + 1) // includes start()
    expect(renders.every(alpha => alpha >= 0 && alpha < 1)).toBe(true)
  }
})

it('caps catch-up after a stall and defaults to normal speed', () => {
  const { advance, ticks } = clock()
  advance(5000)
  expect(ticks).toEqual([0, 1, 2])
  advance(5020)
  expect(ticks).toHaveLength(3)
})

it('discards accelerated time when combat ends mid-frame', () => {
  let speed = 4
  const { advance, ticks, renders } = clock(() => speed, tick => {
    if (tick === 1) speed = 1
  })
  advance(100)
  expect(ticks).toEqual([0, 1])
  expect(renders.at(-1)).toBe(0)
  advance(140)
  expect(ticks).toEqual([0, 1, 2])
})
