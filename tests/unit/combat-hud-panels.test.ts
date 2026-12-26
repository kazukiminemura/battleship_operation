import { describe, expect, it } from 'vitest'
import { HUD } from '../../src/game/ui/hud'
import { galleryStatus } from '../../src/game/ui/gallery-status'
import { commandLayout } from '../../src/game/ui/command-layout'
import { createInitialState } from '../../src/game/data/masterdata'
import { systemRatings } from '../../src/game/data/system-ratings'

describe('combat instrument panels', () => {
  it('counts automatic AA by type and tracks the next loaded mount without counting empty guns', () => {
    const mounts = [
      { type: 'twin', ready: 160, spent: 2 },
      { type: 'twin', ready: 100, spent: 0 },
      { type: 'twin', ready: 112, spent: 4 },
      { type: 'triple', ready: 101, spent: 2700 },
    ] as const
    expect(galleryStatus([], 100)).toEqual([])
    expect(galleryStatus(mounts, 100)).toMatchObject([
      { ammo: 1614, ready: 1, total: 3, next: 12 },
      { ammo: 0, ready: 0, total: 1, next: Infinity },
    ])
    expect(galleryStatus(mounts, 112)[0]).toMatchObject({ ready: 2, next: 48 })
    expect(galleryStatus(mounts, 160)[0]).toMatchObject({ ready: 3, next: Infinity })
  })

  it('colors, labels and blocks the sensor panel according to the fitted sonar and radar', () => {
    const labels = new Map<string, string>()
    const target = {
      canvas: { width: 1440, height: 900 },
      fillStyle: '',
      fillText(label: string) { labels.set(label, this.fillStyle) },
      measureText: () => ({ width: 50 }),
      createLinearGradient: () => ({ addColorStop() {} }),
    }
    const ctx = new Proxy(target, { get: (obj, key) => obj[key as keyof typeof obj] ?? (() => {}) })
    const hud = new HUD({ ...target.canvas, getContext: () => ctx } as unknown as HTMLCanvasElement)
    const state = createInitialState()
    const player = state.entities.get('ship.player')
    if (player?.kind !== 'ship') throw new Error('missing flagship')
    const panelY = 900 - commandLayout(1440).height - 90
    for (const [parts, label, color] of [
      [[], '', ''],
      [['sonar'], '音探', '#6abaff'],
      [['radar'], '電探', '#ff8585'],
      [['sonar', 'radar'], '音探＋電探', '#66eb9b'],
      [['auto-loader'], '', ''],
      [['fantasy-radar'], '電探', '#ff8585'],
      [['sonar', 'aegis'], '音探＋電探', '#66eb9b'],
    ] as const) {
      labels.clear()
      player.systems = systemRatings(parts.map(id => ({ partId: 'part.aux.' + id })))
      hud.render(state, 0, 16000, false)
      expect(labels.has('MAP')).toBe(true)
      expect([...labels.keys()].filter(text => /^(音探|電探)/.test(text))).toEqual(label ? [label] : [])
      if (label) expect(labels.get(label)).toBe(color)
      expect(hud.containsPanel(1200, panelY)).toBe(!!label)
      expect(hud.containsPanel(1350, panelY)).toBe(true)
    }
    expect(hud.containsPanel(80, panelY)).toBe(false)
    expect(hud.containsPanel(720, panelY)).toBe(false)
    expect(hud.containsPanel(720, 420)).toBe(false)
  })
})
