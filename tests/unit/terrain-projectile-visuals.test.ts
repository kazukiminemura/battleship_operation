import { describe, expect, it } from 'vitest'
import { pointInCoast } from '../../src/game/data/coastlines'
import { createIslandSurface } from '../../src/game/rendering/island-terrain'
import { projectilePixelSize, projectileVisualPoint, shellDisplaySize } from '../../src/game/rendering/projectile-renderer'
import { worldUnitsPerMetre } from '../../src/game/data/ship-dimensions'
import type { ProjectileEntity } from '../../src/game/simulation/types'

describe('terrain and projectile visuals', () => {
  it('makes main shells wider and longer with caliber even at minimum zoom', () => {
    let previous = { diameter: 0, length: 0 }
    for (const mm of [100, 127, 203, 406, 460, 500, 1000]) {
      const size = shellDisplaySize(mm, .4, .1)
      expect(size.diameter).toBeGreaterThan(previous.diameter)
      expect(size.length).toBeGreaterThan(previous.length)
      previous = size
    }
  })

  it.each([
    ['gun', 'weapon.gun.127mm.twin', .508, .127],
    ['gun', 'weapon.gun.460mm', 1.84, .46],
    ['aa', 'weapon.aa.20mm.dd', .08, .02],
    ['missile', 'weapon.missile.antiship.dd', 6, .45],
    ['aa', 'weapon.aa.sam.cl', 4, .25],
    ['torpedo', 'weapon.torpedo.610mm.dd', 9.15, .61],
  ] as const)('keeps %s %s proportional to the hull at all zooms', (weaponType, weaponId, length, diameter) => {
    for (const zoom of [.5, 1.6, 4]) {
      const scale = .105 * zoom
      const shot = { weaponType, weaponId } as ProjectileEntity
      const size = projectilePixelSize(shot, 'destroyer', scale, scale * .8)
      const metre = worldUnitsPerMetre('destroyer') * scale
      expect(size.length).toBeCloseTo(length * metre * .8, 8)
      expect(size.diameter).toBeCloseTo(diameter * metre * Math.SQRT2, 8)
    }
  })

  it('matches collision geometry on both sides of a deep inlet and at its tip', () => {
    const points = [
      { x: 0, y: 0 }, { x: 240, y: 0 }, { x: 480, y: 560.5 },
      { x: 700, y: 0 }, { x: 956, y: 0 }, { x: 956, y: 956 }, { x: 0, y: 956 },
    ]
    const tile = createIslandSurface({ id: 'inlet', x: 480, y: 480, rx: 480, ry: 480, points }, 64)
    for (let row = 1; row < tile.size - 1; row++) {
      const y = tile.minY + (row + .5) * tile.spanY / tile.size
      const mask = Array.from({ length: tile.size - 2 }, (_, col) =>
        tile.pixels[(row * tile.size + col + 1) * 4 + 3] === 255)
      expect(mask).toEqual(mask.map((_, col) =>
        pointInCoast(tile.minX + (col + 1.5) * tile.spanX / tile.size, y, points)))
    }
  })

  it('bakes repeatable, varied terrain while leaving sea transparent', () => {
    const island = { id: 'test', x: 100, y: 100, rx: 80, ry: 60 }
    const a = createIslandSurface(island, 32)
    expect(a.pixels).toEqual(createIslandSurface(island, 32).pixels)
    expect(a.pixels[3]).toBe(0)
    expect(a.pixels[(16 * 32 + 16) * 4 + 3]).toBe(255)
    const colors = new Set(Array.from({ length: 32 * 32 }, (_, i) => a.pixels[i * 4 + 1]))
    expect(colors.size).toBeGreaterThan(12)
  })

  it.each(['weapon.gun.100mm.l30', 'weapon.secondary.152mm.twin'])('keeps %s low without shifting the impact', weaponId => {
    const shot = { weaponType: 'gun', weaponId, pos: { x: 400, y: 0, z: 0 }, vel: { x: 25, y: 0, z: 0 },
      initialLifetime: 32, lifetime: 16, maxHeight: 220 } as ProjectileEntity
    const project = (x: number, y: number): [number, number] => [x, y]
    const point = (p: number) => projectileVisualPoint({ scale: 1 }, project, shot, p)
    expect(point(0)).toMatchObject({ hx: 0, hy: 0 })
    expect(point(.5)).toMatchObject({ hx: 400, hy: -44 })
    expect(point(1)).toMatchObject({ hx: 800, hy: 0 })
  })

  it('keeps shells on their projected path and torpedoes at sea level', () => {
    const proj = { weaponType: 'gun', pos: { x: 50, y: 0, z: 0 }, vel: { x: 1, y: 0, z: 0 }, launchPos: { x: 0, y: 0, z: 0 }, initialLifetime: 100, lifetime: 50, maxHeight: 20 } as ProjectileEntity
    const project = (x: number, y: number): [number, number] => [x, y]
    expect(projectileVisualPoint({ scale: 1 }, project, proj, 0).heightPx).toBe(0)
    expect(projectileVisualPoint({ scale: 1 }, project, proj, 1).heightPx).toBe(0)
    expect(projectileVisualPoint({ scale: 1 }, project, proj, 0.5)).toMatchObject({ hx: 50, hy: -20 })
    expect(projectileVisualPoint({ scale: 1 }, project, { ...proj, weaponType: 'torpedo' }, 0.5).heightPx).toBe(0)
  })

  it('tracks actual missile and torpedo positions even with an offset aim point', () => {
    const iso = { scale: 1 }
    const project = (x: number, y: number): [number, number] => [x, y]
    const shot = { weaponType: 'missile', launchPos: { x: 0, y: 0, z: 20 }, targetPos: { x: 1800, y: 800, z: 0 },
      pos: { x: 100, y: 20, z: 0 }, vel: { x: 10, y: 2, z: 0 }, initialLifetime: 100, lifetime: 90, maxHeight: 400 } as ProjectileEntity
    const sample = (p: number) => projectileVisualPoint(iso, project, shot, p)
    expect(sample(.1)).toMatchObject({ sx: 100, sy: 20 })
    expect(sample(.2).heightPx).toBeGreaterThan(sample(.7).heightPx)
    expect(sample(1)).toMatchObject({ hx: 1000, hy: 200, heightPx: 0 })
    expect(projectileVisualPoint(iso, project, { ...shot, weaponType: 'torpedo' }, .03))
      .toMatchObject({ hx: 30, hy: 6, heightPx: 0 })
  })

  it('retains muzzle and AA heights and accelerates bomb descent', () => {
    const shot = { weaponType: 'gun', launchPos: { x: 0, y: 0, z: 120 }, pos: { x: 0, y: 0, z: 120 },
      vel: { x: 4, y: 0, z: 2 }, initialLifetime: 30, lifetime: 30, maxHeight: 15 } as ProjectileEntity
    const height = (p: number) => projectileVisualPoint({ scale: 1 }, () => [0, 0], shot, p).heightPx
    expect(height(0)).toBe(120)
    shot.weaponId = 'weapon.aircraft.bomb'
    expect(height(.5)).toBe(90)
    expect(height(1)).toBe(0)
    shot.weaponType = 'aa'
    shot.aircraftOnly = true
    expect(height(.5)).toBe(150)
  })
})
