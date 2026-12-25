import { describe, expect, it } from 'vitest'
import { HUD } from '../../src/game/ui/hud'
import { galleryStatus } from '../../src/game/ui/gallery-status'
import { commandLayout } from '../../src/game/ui/command-layout'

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

  it('blocks shots through the chart and radar but frees the former bridge area', () => {
    const hud = new HUD({ width: 1440, height: 900, getContext: () => ({}) } as unknown as HTMLCanvasElement)
    const panelY = 900 - commandLayout(1440).height - 90
    expect(hud.containsPanel(80, panelY)).toBe(false)
    expect(hud.containsPanel(1200, panelY)).toBe(true)
    expect(hud.containsPanel(1350, panelY)).toBe(true)
    expect(hud.containsPanel(720, panelY)).toBe(false)
    expect(hud.containsPanel(720, 420)).toBe(false)
  })
})
