import { describe, it, expect } from 'vitest'
import { HULL_CATALOG, NATIONAL_HULLS } from '../../src/game/data/hull-catalog'
import { DRAWING_HEIGHT, DRAWING_LENGTH, drawingFrame, deckDrawing, partDrawing } from '../../src/designer/drawing-frame'
import { sideDragCell } from '../../src/designer/design-preview'
import { blankDesign, canPlaceHLGPart, defaultHLGDesign, HLG_PART_BY_ID, validateHLGDesign } from '../../src/designer/hlg-system'

describe('metric orthographic ship drawings', () => {
  it.each(['hull.destroyer.basic', 'hull.cruiser.player'])('draws aerials on the %s elevation only while a bridge is installed', id => {
    const hull = HULL_CATALOG.find(h => h.templateId === id)!
    const frame = drawingFrame(hull)
    const design = defaultHLGDesign(hull)
    expect(deckDrawing(frame, design)).toMatchObject({ aviation: false, side: '', aerials: expect.stringMatching(/M.+L/) })
    const bare = { ...design, components: design.components.filter(c => c.category !== 'bridge') }
    expect(deckDrawing(frame, bare).aerials).toBe('')
  })

  it('rejects stern weapons and preserves the legacy drawing fallback', () => {
    const hull = HULL_CATALOG.find(entry => entry.shipType === 'battleship')
    if (!hull) throw new Error('Missing battleship')
    const frame = drawingFrame(hull)
    const design = defaultHLGDesign(hull)
    const guns = design.components.filter(c => HLG_PART_BY_ID[c.partId]?.type === 'gun')
    const bow = guns[0], aft = guns[2]
    if (!bow || !aft) throw new Error('Missing main battery')
    expect(frame.origin(bow).x).toBeGreaterThan(frame.origin(aft).x)
    expect(deckDrawing(frame, design).aviation).toBe(true)
    const adjusted = { ...design, components: design.components.map(c => c === aft
      ? { ...c, cell: { ...c.cell, r: frame.spec.rows - 15 } } : c) }
    expect(validateHLGDesign(hull, adjusted).join()).toContain('航空機配備区画')
    expect(deckDrawing(frame, adjusted).aviation).toBe(false)
    expect(deckDrawing(frame, design).aviation).toBe(true)
  })

  it('reserves the carrier runway but leaves room for weapons on the starboard edge', () => {
    const hull = NATIONAL_HULLS.find(h => h.templateId === 'hull.national.jp.cv.1')!
    const { spec } = drawingFrame(hull)
    const aa = defaultHLGDesign(hull).components.find(c => HLG_PART_BY_ID[c.partId]?.type === 'aa')!
    const part = HLG_PART_BY_ID[aa.partId]!
    const accepts = (c: number) => canPlaceHLGPart(hull, blankDesign(hull), part, { c, r: Math.floor(spec.rows / 2) }, 0, 0)
    expect(accepts(spec.centerC)).toBe(false)
    expect(accepts(spec.centerC + Math.floor(spec.beamCells / 3))).toBe(true)
  })

  it.each([
    ['destroyer', 118.4, 10.4],
    ['cruiser', 203.8, 19],
    ['battleship', 263, 36.9],
  ] as const)('matches the dock proportions and saved cells of the %s', (kind, length, beam) => {
    const hull = HULL_CATALOG.find(entry => entry.shipType === kind)
    if (!hull) throw new Error(kind)
    const frame = drawingFrame(hull)
    expect(DRAWING_LENGTH / frame.metre).toBeCloseTo(length)
    expect(frame.beam / frame.metre).toBeCloseTo(beam)
    const weapons = defaultHLGDesign(hull).components.filter(part => part.category === 'weapon')
    expect(weapons.length).toBeGreaterThan(0)
    for (const component of weapons) {
      const { x, y } = frame.origin(component)
      expect(x).toBeCloseTo(frame.left + frame.width - (component.cell.r + .5) * frame.pitch)
      expect(y).toBeCloseTo((component.cell.c - frame.spec.centerC) * frame.across)
      expect(sideDragCell(component.cell, frame.pitch * 2, 1000, DRAWING_HEIGHT, frame.spec.rows, frame.pitch, DRAWING_HEIGHT))
        .toEqual({ ...component.cell, r: component.cell.r - 2 })
    }
    const first = weapons[0]
    if (!first) throw new Error('Missing forward turret')
    const part = HLG_PART_BY_ID[first.partId]
    if (!part) throw new Error(first.partId)
    const paths = partDrawing(frame, first, part)
    expect(paths.plan).toMatch(/^M/)
    expect(paths.side).toMatch(/^M/)
    expect(partDrawing(frame, { ...first, rotation: 90 }, part).plan).not.toEqual(paths.plan)
  })
})
