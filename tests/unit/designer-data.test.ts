import { beforeEach, describe, expect, it } from 'vitest'
import { initialProgress } from '../../src/game/campaign/progress'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { defaultHLGDesign } from '../../src/designer/hlg-system'
import { inspectDesignSlot, LEGACY_STORAGE_KEY, loadDesignerState, PREVIOUS_STORAGE_KEY, saveDesign, STORAGE_KEY } from '../../src/designer/data'

const battleship = HULL_CATALOG.find(hull => hull.templateId === 'hull.battleship.basic')!

describe('designer save slots', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    globalThis.localStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value) },
      removeItem: (key: string) => { store.delete(key) },
      clear: () => { store.clear() },
      key: (index: number) => Array.from(store.keys())[index] ?? null,
      get length() { return store.size },
    } as Storage
  })

  it('retires only the unresearched former bow launcher without rewriting the slot', () => {
    const dd = HULL_CATALOG.find(h => h.templateId === 'hull.destroyer.basic')!
    const design = defaultHLGDesign(dd)
    const partId = 'part.weapon.weapon.torpedo.asw.depth'
    const launcher = { instanceId: 'former-bow', partId, weaponSlot: 5, category: 'weapon' as const,
      cell: { c: 6, r: 4 }, rotation: 0 as const, barrels: 1, mountHeight: 0 }
    design.components.push(launcher)
    saveDesign(design)
    const raw = localStorage.getItem(STORAGE_KEY)
    const start = initialProgress()
    const restored = loadDesignerState(dd, 1, start).design
    expect(restored.components).toEqual(design.components.slice(0, -1))
    expect(inspectDesignSlot(1, start).design).toEqual(restored)
    expect(localStorage.getItem(STORAGE_KEY)).toBe(raw)
    expect(loadDesignerState(dd, 1, { ...start, equipment: [partId] }).design.components).toContainEqual(launcher)
    launcher.weaponSlot = 6
    saveDesign(design)
    expect(inspectDesignSlot(1, start).design?.components).toContainEqual(launcher)
  })

  it('distinguishes empty, protected and unreadable designs from a loadable slot', () => {
    const p = initialProgress()
    const dd = HULL_CATALOG.find(h => h.templateId === 'hull.destroyer.basic')!
    expect(inspectDesignSlot(1, p)).toMatchObject({ raw: null, name: '空き' })
    saveDesign(defaultHLGDesign(battleship))
    const locked = inspectDesignSlot(1, p)
    expect(locked.name).toBe(battleship.name)
    expect(locked.blocked).toBeTruthy()
    expect(locked.design).toBeUndefined()
    localStorage.setItem(STORAGE_KEY, '{')
    expect(inspectDesignSlot(1, p)).toMatchObject({ raw: '{', name: '読込できない設計図' })
    const design = defaultHLGDesign(dd)
    localStorage.setItem(PREVIOUS_STORAGE_KEY, JSON.stringify({ design }))
    localStorage.removeItem(STORAGE_KEY)
    expect(inspectDesignSlot(1, p).design).toEqual(loadDesignerState(dd).design)
  })

  it('requires a fresh confirmation if a different tab changes the slot', () => {
    const p = initialProgress()
    const dd = HULL_CATALOG.find(h => h.templateId === 'hull.destroyer.basic')!
    const design = defaultHLGDesign(dd)
    expect(saveDesign(design, 1, p, undefined, null)).toBe(true)
    const original = inspectDesignSlot(1, p)
    const replacement = { ...design, components: [] }
    expect(saveDesign(replacement, 1, p, undefined, null)).toBe(false)
    expect(saveDesign(replacement, 1, p, undefined, original.raw)).toBe(true)
    expect(saveDesign(design, 1, p, undefined, original.raw)).toBe(false)
    expect(inspectDesignSlot(1, p).design?.components).toEqual([])
  })

  it('keeps four save slots isolated', () => {
    const slotTwoDesign = {
      ...defaultHLGDesign(battleship),
      armorPlan: { belt: 7, deck: 3, bulkhead: 2 },
    }
    saveDesign(slotTwoDesign, 2)

    expect(loadDesignerState(battleship, 2).design.armorPlan).toEqual({ belt: '14cm', deck: '10cm', bulkhead: 2 })
    expect(loadDesignerState(battleship, 1).design.armorPlan).not.toEqual(slotTwoDesign.armorPlan)
  })

  it('protects an unavailable hull from deployment autosaves until unlocked', () => {
    const special = HULL_CATALOG.find(hull => hull.templateId === 'hull.bb.yukimura')
    if (!special) throw new Error('Missing special hull')
    const saved = defaultHLGDesign(special)
    saveDesign(saved)
    const original = localStorage.getItem(STORAGE_KEY)
    const replacement = defaultHLGDesign(battleship)
    expect(saveDesign(replacement, 1, 1)).toBe(false)
    expect(localStorage.getItem(STORAGE_KEY)).toBe(original)
    expect(saveDesign(replacement, 1, 2)).toBe(true)
  })

  it('keeps the old single-save key readable as slot one', () => {
    const previousDesign = {
      ...defaultHLGDesign(battleship),
      armorPlan: { belt: 4, deck: 4, bulkhead: 1 },
    }
    localStorage.setItem(PREVIOUS_STORAGE_KEY, JSON.stringify({ design: previousDesign }))

    expect(loadDesignerState(battleship, 1).design.armorPlan).toEqual({ belt: '12cm', deck: '12cm', bulkhead: 1 })
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(localStorage.getItem(LEGACY_STORAGE_KEY)).toBeNull()
  })
})
