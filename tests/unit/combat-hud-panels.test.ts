import { describe, expect, it } from 'vitest'
import { HUD } from '../../src/game/ui/hud'
import { galleryStatus } from '../../src/game/ui/gallery-status'
import { commandLayout, hasEscortControls } from '../../src/game/ui/command-layout'
import { drawOrders, plotOrders } from '../../src/game/ui/battle-orders'
import { deployEscorts } from '../../src/game/simulation/escorts'
import { createInitialState } from '../../src/game/data/masterdata'
import { WAVE_BEAM_TICKS, WAVE_CANNON_ID, WAVE_CHARGE_TICKS } from '../../src/game/data/extended-weapons'
import { systemRatings } from '../../src/game/data/system-ratings'

describe('combat instrument panels', () => {
  it.each([[1280, 720], [390, 844]])('tracks wave charge in the weapon control at %i × %i', (width, height) => {
    const state = createInitialState()
    const ship = state.entities.get('ship.player')
    if (ship?.kind !== 'ship') throw new Error('missing flagship')
    const gun = ship.weapons[0]!
    gun.id = WAVE_CANNON_ID
    gun.name = '波動砲'
    const labels: string[] = []
    const drawing = {
      canvas: { width, height },
      fillText: (text: string) => labels.push(text),
      measureText: () => ({ width: 45 }),
      createLinearGradient: () => ({ addColorStop() {} }),
    }
    const ctx = new Proxy(drawing, { get: (obj, key) => obj[key as keyof typeof obj] ?? (() => {}) })
    const hud = new HUD({ ...drawing.canvas, getContext: () => ctx } as unknown as HTMLCanvasElement)
    const draw = () => {
      labels.length = 0
      hud.render(state, 0, 96000, false)
      return labels
    }
    expect(draw().some(label => label.includes('波動砲'))).toBe(true)
    gun.waveCharge = { target: ship.pos, startedAt: 10, fireAt: 10 + WAVE_CHARGE_TICKS }
    state.tick = 10 + WAVE_CHARGE_TICKS / 2
    expect(draw()).toContain('チャージ 50%')
    expect(labels).toContain('波動砲・強制停止')
    state.tick = gun.waveCharge.fireAt
    gun.waveCharge = undefined
    gun.waveBeam = { startedAt: state.tick, endsAt: state.tick + WAVE_BEAM_TICKS, aimDistance: 600, emitters: [] }
    gun.ammo = 0
    gun.cooldownTick = 10
    expect(draw()).toContain('照射中')
    expect(labels).not.toContain('波動砲・強制停止')
    gun.waveBeam = undefined
    gun.ammo = 1
    expect(draw()).toContain('装填中')
    expect(labels).not.toContain('チャージ 50%')
  })

  it('shows nine escorts in three rows and keeps radar and orders active for the last survivor', () => {
    const state = deployEscorts({ ...createInitialState(), entryPath: [], bonus: undefined }, Array(9).fill('guard'))
    const labels: string[] = [], dots: number[] = []
    const drawing = {
      canvas: { width: 1280, height: 720 },
      save() {}, restore() {},
      fillText(text: string) { labels.push(text) },
      fillRect(x: number, _y: number, w: number) { if (w === 4) dots.push(x) },
    }
    const ctx = drawing as unknown as CanvasRenderingContext2D
    drawOrders(ctx, state, [])
    expect(labels.slice(-3)).toMatchObject([
      expect.stringMatching(/護衛1 .*護衛2 .*護衛3 /),
      expect.stringMatching(/護衛4 .*護衛5 .*護衛6 /),
      expect.stringMatching(/護衛7 .*護衛8 .*護衛9 /),
    ])
    plotOrders(ctx, state, (x, y) => [x, y])
    expect(dots).toHaveLength(9)
    for (let i = 1; i <= 8; i++) {
      const ship = state.entities.get('ship.escort.' + i)
      if (ship?.kind !== 'ship') throw new Error('missing escort ' + i)
      ship.destroyed = true
    }
    expect(hasEscortControls(state)).toBe(true)
    drawing.canvas = { width: 640, height: 224 }
    drawOrders(ctx, { ...state, selectedEscort: 'ship.escort.9' }, [])
    expect(labels.at(-1)).toContain('生存 1/9　護衛9')
    state.entities.delete('ship.escort.9')
    expect(hasEscortControls(state)).toBe(false)
  })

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
