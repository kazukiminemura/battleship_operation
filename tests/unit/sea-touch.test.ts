import { afterEach, describe, expect, it, vi } from 'vitest'
import { InputAdapter } from '../../src/game/input/adapter'
import type { CanvasRenderer } from '../../src/game/rendering/canvas'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function setup() {
  vi.useFakeTimers()
  const win = Object.assign(new EventTarget(), { setTimeout, clearTimeout })
  vi.stubGlobal('window', win)
  const canvas = Object.assign(new EventTarget(), { getBoundingClientRect: () => ({ left: 0, top: 0 }) })
  const onPinch = vi.fn()
  const input = new InputAdapter(canvas as unknown as HTMLCanvasElement, {
    s2w: (x: number, y: number) => [x, y],
    getZoom: () => 1.5,
  } as CanvasRenderer, {
    canZoomAt: (_, y) => y < 500,
    touchTurnAt: (x, y) => y >= 500 || x <= 100 ? 'left' : x >= 300 ? 'right' : undefined,
    onPinch,
  })
  input.selectWeaponMode(0)
  function touch(type: 'down' | 'up' | 'move' | 'cancel', pointerId: number, clientX: number, clientY = 200) {
    const target = type === 'up' || type === 'cancel' ? win : canvas
    target.dispatchEvent(Object.assign(new Event('pointer' + type), {
      pointerType: 'touch', button: 0, pointerId, clientX, clientY,
    }))
  }
  return { input, touch, onPinch }
}

describe('battlefield touch gestures', () => {
  it('uses the latest aim and cancels a turn when the finger slips into the firing zone', () => {
    const { input, touch } = setup()
    touch('down', 3, 95)
    touch('move', 3, 115)
    touch('up', 3, 115)
    expect(input.pollCommands(0)).toEqual([])
    touch('down', 1, 95)
    touch('move', 1, 115)
    vi.advanceTimersByTime(100)
    touch('up', 1, 115)
    expect(input.pollCommands(1)).toEqual([])
    touch('down', 2, 150)
    touch('move', 2, 230)
    vi.advanceTimersByTime(100)
    expect(input.pollCommands(2)).toMatchObject([{ type: 'fire.slot', target: { x: 230, y: 200 } }])
  })

  it('delivers quick edge and center taps exactly once', () => {
    const { input, touch } = setup()
    for (const [x, command] of [
      [40, { type: 'rotate', value: -0.04 }],
      [360, { type: 'rotate', value: 0.04 }],
      [200, { type: 'fire.slot', target: { x: 200, y: 200 } }],
    ] as const) {
      touch('down', 1, x)
      touch('up', 1, x)
      expect(input.pollCommands(1)).toMatchObject([command])
      vi.advanceTimersByTime(150)
      expect(input.pollCommands(2)).toEqual([])
    }
  })

  it.each([40, 200])('pinching from x=%i suppresses steering and shots until both fingers lift', x => {
    const { input, touch, onPinch } = setup()
    touch('down', 1, x)
    vi.advanceTimersByTime(20)
    touch('down', 2, x + 100)
    touch('move', 2, x + 180)
    expect(onPinch).toHaveBeenLastCalledWith(2.7)
    vi.advanceTimersByTime(150)
    expect(input.pollCommands(1)).toEqual([])
    touch('cancel', 2, x + 180)
    touch('move', 1, 200)
    touch('up', 1, 200)
    expect(input.pollCommands(2)).toEqual([])
    touch('down', 3, 200)
    touch('up', 3, 200)
    expect(input.pollCommands(3)).toMatchObject([{ type: 'fire.slot' }])
  })

  it('cancels pending touch actions on pointer cancellation, blur or pause', () => {
    const { input, touch } = setup()
    for (const cancel of [
      () => touch('cancel', 1, 40),
      () => window.dispatchEvent(new Event('blur')),
      () => { input.setSuspended(true); input.setSuspended(false) },
    ]) {
      touch('down', 1, 40)
      cancel()
      vi.advanceTimersByTime(150)
      expect(input.pollCommands(1)).toEqual([])
    }
  })

  it.each([true, false])('keeps HUD steering independent of center fire, helm first = %s', helmFirst => {
    const { input, touch, onPinch } = setup()
    if (helmFirst) touch('down', 1, 40, 550)
    touch('down', 2, 200)
    if (!helmFirst) touch('down', 1, 40, 550)
    vi.advanceTimersByTime(150)
    touch('move', 2, 210)
    expect(input.pollCommands(1)).toMatchObject([{ type: 'rotate', value: -0.04 }, { type: 'fire.slot' }])
    touch('up', 1, 40, 550)
    expect(input.pollCommands(2)).toMatchObject([{ type: 'fire.slot', target: { x: 210, y: 200 } }])
    touch('up', 2, 210)
    expect(input.pollCommands(3)).toEqual([])
    expect(onPinch).not.toHaveBeenCalled()
  })
})
