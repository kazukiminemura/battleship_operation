import { afterEach, describe, expect, it, vi } from 'vitest'
import { InputAdapter } from '../../src/game/input/adapter'
import type { CanvasRenderer } from '../../src/game/rendering/canvas'

afterEach(() => { vi.unstubAllGlobals() })

function setup() {
  const events = new EventTarget()
  vi.stubGlobal('window', events)
  const canvas = Object.assign(new EventTarget(), { getBoundingClientRect: () => ({ left: 10, top: 20 }) })
  const zoom: string[] = []
  const input = new InputAdapter(canvas as unknown as HTMLCanvasElement, {} as CanvasRenderer, {
    onZoomIn: () => zoom.push('in'),
    onZoomOut: () => zoom.push('out'),
    canFireAt: (x, y) => x >= 100 && y >= 100,
  })
  const wheel = (deltaY: number, ctrlKey = false, clientX = 110) => {
    const event = Object.assign(new Event('wheel', { cancelable: true }), { deltaY, ctrlKey, clientX, clientY: 120 })
    canvas.dispatchEvent(event)
    return event
  }
  const keydown = (init: KeyboardEventInit) => {
    const event = Object.assign(new Event('keydown', { cancelable: true }), { repeat: false, ...init })
    events.dispatchEvent(event)
    return event
  }
  return { input, zoom, wheel, keydown }
}

describe('battle camera zoom', () => {
  it.each([false, true])('handles wheel up and down and prevents browser actions (ctrlKey=%s)', ctrlKey => {
    const { wheel, zoom } = setup()
    expect(wheel(-100, ctrlKey).defaultPrevented).toBe(true)
    expect(wheel(100, ctrlKey).defaultPrevented).toBe(true)
    expect(zoom).toEqual(['in', 'out'])
  })

  it('excludes the HUD using canvas-relative coordinates', () => {
    const { wheel, zoom } = setup()
    wheel(-100, false, 109)
    wheel(100, true, 109)
    expect(zoom).toEqual([])
  })

  it('accepts JIS Shift+Semicolon and Ctrl+Minus', () => {
    const { keydown, zoom } = setup()
    keydown({ code: 'Semicolon', key: '+', shiftKey: true })
    expect(keydown({ code: 'Minus', key: '-', ctrlKey: true }).defaultPrevented).toBe(true)
    expect(zoom).toEqual(['in', 'out'])
  })

  it('ignores wheel and keyboard zoom while suspended', () => {
    const { input, wheel, keydown, zoom } = setup()
    input.setSuspended(true)
    wheel(-100)
    wheel(100, true)
    keydown({ code: 'Minus', key: '-', ctrlKey: true })
    expect(zoom).toEqual([])
  })
})
