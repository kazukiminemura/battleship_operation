import { describe, expect, it } from 'vitest'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { calculateHLGStats, defaultHLGDesign, hlgDesignToLoadout, HLG_PARTS, hlgGridSpec, canPlaceHLGPart, type HLGCell } from '../../src/designer/hlg-system'
import { initialDesignHistory, reduceDesignHistory } from '../../src/designer/design-history'
import { makePlacementComponents, mirroredPlacementCell, mirroredRotation, mirrorWeaponEdit } from '../../src/designer/design-placement'

const hull = HULL_CATALOG.find(h => h.templateId === 'hull.battleship.basic')!
const part = HLG_PARTS.find(p => p.type === 'aa' && p.allowedShipClasses.includes('battleship'))!

function placementFixture() {
  const design = { ...defaultHLGDesign(hull), components: [] }
  const spec = hlgGridSpec(hull)
  for (const ratio of [.35, .5, .65]) for (let c = spec.centerC - 2; c > 0; c--) {
    const cell: HLGCell = { c, r: Math.round(spec.topR + spec.lengthCells * ratio) }
    const pair = makePlacementComponents(hull, design, part, cell, 0, 0, true)
    if (pair.length === 2) return { design, cell, pair }
  }
  throw new Error('No legal mirrored AA placement')
}

describe('drafting workbench edits', () => {
  it('merges either side into one combat mount and restores both identities on undo', () => {
    const { design, cell, pair } = placementFixture()
    const original = { ...design, components: pair }
    const centre = { ...cell, c: hlgGridSpec(hull).centerC }
    for (const source of pair) {
      const preview = mirrorWeaponEdit(hull, original, source, centre, true)
      const edit = mirrorWeaponEdit(hull, original, source, centre)
      expect(edit.design).toEqual(preview.design)
      expect(edit.design.components).toMatchObject([{ instanceId: source.instanceId, cell: centre }])
      expect(hlgDesignToLoadout(hull, edit.design)[0]!.mounts).toHaveLength(1)
      const history = reduceDesignHistory(initialDesignHistory(original), { type: 'edit', update: edit.design })
      expect(reduceDesignHistory(history, { type: 'undo' }).present.components).toEqual(pair)
    }
    const unrelated = { ...pair[1]!, weaponSlot: 1 }
    const separate = { ...design, components: [pair[0]!, unrelated] }
    expect(mirrorWeaponEdit(hull, separate, pair[0]!, centre).design.components).toContain(unrelated)
  })

  it('turns both mounts aft only after crossing the middle of the hull', () => {
    const { design, cell, pair } = placementFixture()
    const { topR, lengthCells } = hlgGridSpec(hull)
    const middle = { ...cell, r: topR + lengthCells / 2 - 1 }
    const centered = mirrorWeaponEdit(hull, { ...design, components: pair }, pair[0]!, middle).design
    expect(centered.components.map(c => c.rotation)).toEqual([0, 0])
    const aft = mirrorWeaponEdit(hull, centered, centered.components[0]!, { ...middle, r: middle.r + 1 })
    expect(aft.status).toBe('paired')
    expect(aft.design.components.map(c => c.rotation)).toEqual([180, 180])
  })

  it('mirrors an existing mount and reuses its partner on the next move', () => {
    const { design, cell, pair } = placementFixture()
    const source = { ...pair[0]!, cell: { ...cell, c: hlgGridSpec(hull).centerC }, mountHeight: 4, barrels: 2, rotation: 270 as const }
    const original = { ...design, components: [source] }
    const preview = mirrorWeaponEdit(hull, original, source, cell, true)
    expect(preview.design.components[1]?.instanceId).toBe('mirror-preview')
    expect(original.components).toHaveLength(1)
    const edit = mirrorWeaponEdit(hull, original, source, cell)
    expect(edit.status).toBe('added')
    const [left, right] = edit.design.components
    expect(right).toMatchObject({ cell: mirroredPlacementCell(hull, cell), rotation: 0, mountHeight: 4, barrels: 2, weaponSlot: 0 })
    expect(right!.instanceId).not.toBe(source.instanceId)
    const next = mirrorWeaponEdit(hull, edit.design, left!, { ...cell, r: cell.r + 1 })
    expect(next.status).toBe('paired')
    expect(next.design.components.map(c => c.instanceId)).toEqual([left!.instanceId, right!.instanceId])
    expect(next.design.components.map(c => c.cell.r)).toEqual([cell.r + 1, cell.r + 1])
    expect(hlgDesignToLoadout(hull, next.design)[0]!.mounts).toHaveLength(2)
  })

  it('keeps a blocked opposite cell intact and never copies a centreline mount', () => {
    const { design, cell, pair } = placementFixture()
    const source = pair[0]!
    const occupied = { ...design, components: [source, { ...pair[1]!, weaponSlot: 1 }] }
    expect(mirrorWeaponEdit(hull, occupied, source, cell)).toEqual({ design: occupied, status: 'blocked' })
    const single = { ...design, components: [source] }
    const centered = mirrorWeaponEdit(hull, single, source, { ...cell, c: hlgGridSpec(hull).centerC })
    expect(centered.status).toBe('single')
    expect(centered.design.components).toHaveLength(1)
    const rack = HLG_PARTS.find(p => p.partId.endsWith('torpedo.610mm.dd'))!
    expect(mirroredRotation(rack, 90)).toBe(90)
    expect(mirroredRotation(rack, 0)).toBe(180)
  })

  it('toggles symmetric placement and keeps both mounts in the same combat slot', () => {
    const { design, cell, pair } = placementFixture()
    expect(pair[1]!.cell).toEqual(mirroredPlacementCell(hull, cell))
    expect(new Set(pair.map(p => p.instanceId)).size).toBe(2)
    expect(pair.map(p => p.weaponSlot)).toEqual([0, 0])
    const loadout = hlgDesignToLoadout(hull, { ...design, components: pair })
    expect(loadout).toHaveLength(1)
    expect(loadout[0]!.mounts).toHaveLength(2)
    expect(makePlacementComponents(hull, design, part, cell, 0, 0, false)).toHaveLength(1)
    const blockedMirror = { ...design, components: [pair[1]!] }
    expect(makePlacementComponents(hull, blockedMirror, part, cell, 0, 0, true)).toHaveLength(1)
    expect(makePlacementComponents(hull, { ...design, components: pair }, part, cell, 0, 0, true)).toEqual([])
    const center = { ...cell, c: hlgGridSpec(hull).centerC }
    expect(canPlaceHLGPart(hull, design, part, center, 0, 0)).toBe(true)
    expect(makePlacementComponents(hull, design, part, center, 0, 0, true)).toHaveLength(1)
  })

  it('undoes a mirrored pair atomically and restores actual weight, armor and combat loadout', () => {
    const { design, pair } = placementFixture()
    let history = initialDesignHistory(design)
    history = reduceDesignHistory(history, { type: 'edit', update: { ...design, components: pair } })
    const armed = history.present
    history = reduceDesignHistory(history, { type: 'undo' })
    expect(history.present.components).toHaveLength(0)
    expect(hlgDesignToLoadout(hull, history.present)).toHaveLength(0)
    history = reduceDesignHistory(history, { type: 'redo' })
    expect(hlgDesignToLoadout(hull, history.present)).toEqual(hlgDesignToLoadout(hull, armed))
    expect(design.components).toHaveLength(0)
    const complete = defaultHLGDesign(hull)
    const originalStats = calculateHLGStats(hull, complete)
    history = initialDesignHistory(complete)
    history = reduceDesignHistory(history, { type: 'edit', update: previous => ({ ...previous, armorPlan: { ...previous.armorPlan, belt: '61cm' } }) })
    expect(calculateHLGStats(hull, history.present).totalWeight).toBeGreaterThan(originalStats.totalWeight)
    history = reduceDesignHistory(history, { type: 'undo' })
    expect(calculateHLGStats(hull, history.present)).toEqual(originalStats)
    expect(hlgDesignToLoadout(hull, history.present)).toEqual(hlgDesignToLoadout(hull, complete))
  })

  it('drops redo after a new edit and resets history on a hull change', () => {
    const initial = defaultHLGDesign(hull)
    let history = initialDesignHistory(initial)
    const snapshot = JSON.stringify(initial)
    for (let i = 1; i <= 50; i++) history = reduceDesignHistory(history, { type: 'edit', update: previous => ({ ...previous, armorPlan: { ...previous.armorPlan, bulkhead: i } }) })
    expect(history.past).toHaveLength(40)
    history = reduceDesignHistory(history, { type: 'undo' })
    expect(history.future).toHaveLength(1)
    history = reduceDesignHistory(history, { type: 'edit', update: previous => ({ ...previous, armorPlan: { ...previous.armorPlan, bulkhead: 0 } }) })
    expect(history.future).toHaveLength(0)
    const otherHull = HULL_CATALOG.find(h => h.shipType === 'destroyer')!
    history = reduceDesignHistory(history, { type: 'reset', design: defaultHLGDesign(otherHull) })
    expect(reduceDesignHistory(history, { type: 'undo' }).present.hullTemplateId).toBe(otherHull.templateId)
    expect(history.past).toHaveLength(0)
    expect(JSON.stringify(initial)).toBe(snapshot)
  })

})
