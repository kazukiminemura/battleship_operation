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
    const radii = new Map<string, number[]>()
    const target = {
      canvas: { width: 1440, height: 900 },
      fillStyle: '',
      strokeStyle: '',
      ellipse(_x: number, _y: number, radius: number) { this.radius = radius },
      radius: 0,
      beginPath() { this.radius = 0 },
      stroke() {
        if (this.radius) radii.set(this.strokeStyle, [...(radii.get(this.strokeStyle) ?? []), this.radius])
      },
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
    for (const [parts, label, color, range] of [
      [[], '', '', 0],
      [['acoustic'], '音探', '#6abaff', 0],
      [['sonar'], '音探＋電探', '#66eb9b', 22000],
      [['radar'], '電探', '#ff8585', 10000],
      [['radar.mk5'], '電探', '#ff8585', 22000],
      [['sonar.mkgamma'], '音探＋電探', '#66eb9b', 35000],
      [['sonar', 'radar'], '音探＋電探', '#66eb9b', 28000],
      [['auto-loader'], '', '', 0],
      [['fantasy-radar'], '電探', '#ff8585', 22000],
      [['sonar', 'aegis'], '音探＋電探', '#66eb9b', 31000],
    ] as const) {
      player.systems = systemRatings(parts.map(id => ({ partId: 'part.aux.' + id })))
      for (const weather of ['night', 'rain', 'clear'] as const) {
        labels.clear()
        radii.clear()
        hud.render({ ...state, weather }, 0, 96000, false)
        if (!range) continue
        const metres = weather === 'rain' ? range * .8 : range
        expect(labels.has('レーダー最大')).toBe(true)
        expect(labels.has((metres / 1000).toFixed(1) + 'km')).toBe(true)
        expect(labels.has('35.0km')).toBe(true)
        expect(radii.get('#58f5ad')).toEqual([expect.closeTo(80 * metres / 35000), expect.closeTo(160 * metres / 96000)])
      }
      if (range) {
        expect(labels.has('11.8km')).toBe(true)
        expect(radii.get('#8fdcff')).toEqual([expect.closeTo(80 * 11840 / 35000), expect.closeTo(160 * 11840 / 96000)])
      }
      expect(labels.has('MAP')).toBe(true)
      expect([...labels.keys()].filter(text => /^(音探|電探)/.test(text))).toEqual(label ? [label] : [])
      if (label) expect(labels.get(label)).toBe(color)
      if (parts.length === 1 && parts[0] === 'sonar') {
        expect(labels.has('◆1800m')).toBe(true)
      }
      if (label === '音探') {
        expect(labels.has('◆600m')).toBe(true)
        expect(labels.has('3.0km')).toBe(true)
      }
      expect(hud.containsPanel(1200, panelY)).toBe(!!label)
      expect(hud.containsPanel(1350, panelY)).toBe(true)
    }
    expect(hud.containsPanel(80, panelY)).toBe(false)
    expect(hud.containsPanel(720, panelY)).toBe(false)
    expect(hud.containsPanel(720, 420)).toBe(false)
  })
})
