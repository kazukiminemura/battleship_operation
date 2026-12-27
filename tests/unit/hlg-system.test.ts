import { describe, expect, it } from 'vitest'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { gunObstructions } from '../../src/designer/gun-obstructions'
import { MAX_WEAPON_SLOTS } from '../../src/game/simulation/types'
import {
  HLG_PART_BY_ID,
  canPlaceHLGPart,
  calculateHLGStats,
  calculateVitalPartRatio,
  componentRect,
  defaultHLGDesign,
  hlgCellIsInsideHull,
  hlgDesignToLoadout,
  hlgGridSpec,
  makeComponent,
  migrateLegacyDesignerState,
  rotateFootprint,
  validateHLGDesign,
} from '../../src/designer/hlg-system'

const battleship = HULL_CATALOG.find(hull => hull.templateId === 'hull.battleship.basic')!

describe('freeform ship design system', () => {
  it('derives a ship hull mask from the freeform grid', () => {
    const spec = hlgGridSpec(battleship)
    expect(hlgCellIsInsideHull(battleship, { c: spec.centerC, r: spec.topR + 10 })).toBe(true)
    expect(hlgCellIsInsideHull(battleship, { c: 0, r: 0 })).toBe(false)
  })

  it('rotates component footprints for placement', () => {
    expect(rotateFootprint({ w: 4, h: 2 }, 0)).toEqual({ w: 4, h: 2 })
    expect(rotateFootprint({ w: 4, h: 2 }, 90)).toEqual({ w: 2, h: 4 })
  })

  it('uses odd footprints so components can sit exactly on the centerline', () => {
    const spec = hlgGridSpec(battleship)
    const part = HLG_PART_BY_ID['part.weapon.weapon.gun.406mm.twin']!
    const component = makeComponent(part, { c: spec.centerC, r: spec.topR + 40 }, 0)
    const rect = componentRect(component, part)
    expect(part.footprint.w % 2).toBe(1)
    expect(part.footprint.h % 2).toBe(1)
    expect(rect.left + rect.w / 2).toBe(spec.centerC + 0.5)
    expect(Number.isInteger(rect.left)).toBe(true)
  })

  it('rejects overlapping components', () => {
    const part = HLG_PART_BY_ID['part.weapon.weapon.gun.406mm.twin']!
    const design = {
      ...defaultHLGDesign(battleship),
      components: [makeComponent(part, { c: hlgGridSpec(battleship).centerC, r: 16 }, 0)],
    }
    expect(canPlaceHLGPart(battleship, design, part, { c: hlgGridSpec(battleship).centerC, r: 16 }, 0)).toBe(false)
  })

  it('reserves the main and secondary turret rings below deck even on raised mounts', () => {
    const spec = hlgGridSpec(battleship)
    const cell = { c: spec.centerC, r: spec.topR + 90 }
    const base = defaultHLGDesign(battleship)
    for (const id of ['part.boiler.heavy', 'part.turbine.heavy']) {
      const machine = HLG_PART_BY_ID[id]!
      const design = { ...base, components: [makeComponent(machine, cell, 0)] }
      for (const weapon of ['gun.406mm.twin', 'secondary.127mm.bb']) {
        const gun = HLG_PART_BY_ID['part.weapon.weapon.' + weapon]!
        expect(canPlaceHLGPart(battleship, design, gun, cell, 90, 0, 8)).toBe(false)
        const turret = makeComponent(gun, cell, 0, 0)
        expect(canPlaceHLGPart(battleship, { ...base, components: [turret] }, machine, cell, 0)).toBe(false)
        expect(validateHLGDesign(battleship, { ...base, components: [...design.components, turret] }).join()).toContain('旋回部')
      }
      expect(canPlaceHLGPart(battleship, design, HLG_PART_BY_ID['part.weapon.weapon.aa.20mm.dd']!, cell, 0, 0)).toBe(true)
    }
  })

  it('shows both directions on a side secondary, excluding lower turrets and directions outside the arc', () => {
    const spec = hlgGridSpec(battleship)
    const part = HLG_PART_BY_ID['part.weapon.weapon.secondary.127mm.bb']!
    const components = [40, 90, 130, 165].map(r =>
      makeComponent(part, { c: spec.centerC + 9, r: spec.topR + r }, 90, 0))
    const design = { ...defaultHLGDesign(battleship), components }
    const middle = components[1]!
    const blockers = () => gunObstructions(battleship, design).get(middle.instanceId)?.blockers
    expect(blockers()?.map(b => b.direction)).toEqual(['前方', '後方'])
    expect(blockers()?.[1]?.target.component).toBe(components[2])
    middle.mountHeight = 2
    expect(blockers()).toBeUndefined()
    components[3]!.mountHeight = 4
    expect(blockers()?.map(b => b.direction)).toEqual(['後方'])
    for (const item of components) item.cell.c = spec.centerC
    middle.cell.r = spec.topR + 24
    expect(blockers()).toBeUndefined()
  })

  it('still rejects overlapping internal machinery', () => {
    const spec = hlgGridSpec(battleship)
    const boiler = HLG_PART_BY_ID['part.boiler.heavy']!
    const turbine = HLG_PART_BY_ID['part.turbine.heavy']!
    const design = {
      ...defaultHLGDesign(battleship),
      components: [makeComponent(boiler, { c: spec.centerC, r: spec.topR + 90 }, 0)],
    }
    expect(canPlaceHLGPart(battleship, design, turbine, { c: spec.centerC, r: spec.topR + 90 }, 0)).toBe(false)
  })

  it('reports invalid zone placement', () => {
    const part = HLG_PART_BY_ID['part.boiler.heavy']!
    const spec = hlgGridSpec(battleship)
    const component = makeComponent(part, { c: spec.centerC, r: spec.topR + 2 }, 0)
    const design = { ...defaultHLGDesign(battleship), components: [component] }
    expect(validateHLGDesign(battleship, design).some(warning => warning.includes('配置区画'))).toBe(true)
  })

  it.each(HULL_CATALOG)('fits the specified upperworks and light propulsion on $templateId', hull => {
    const design = defaultHLGDesign(hull)
    const battleshipOutfit = ['hull.battleship.basic', 'hull.bb.yukimura'].includes(hull.templateId)
    const upperworks = hull.templateId === 'hull.cruiser.player'
      ? ['part.bridge.ca', 'part.funnel.small.6', 'part.funnel.small.6']
      : battleshipOutfit
        ? ['part.bridge.bb', 'part.funnel.large']
        : ['part.bridge.dd', 'part.funnel.small']
    expect(design.components.filter(c => c.category !== 'weapon').map(c => c.partId).sort()).toEqual([
      'part.aux.acoustic', 'part.aux.radar', 'part.boiler.light', ...upperworks, 'part.turbine.light',
    ])
    const stats = calculateHLGStats(hull, design)
    expect(stats.totalWeight).toBeGreaterThan(0)
    expect(stats.powerProvided).toBeGreaterThan(stats.powerRequired)
    expect(stats.smokeProvided).toBeGreaterThanOrEqual(stats.smokeRequired)
    expect(stats.galleryPower).toBe(battleshipOutfit ? 180 : 0)
    expect(stats.canDeploy).toBe(true)
  })

  it('calculates armor weight from defense grade and vital part length', () => {
    const design = {
      ...defaultHLGDesign(battleship),
      armorPlan: { belt: '43cm' as const, deck: '25cm' as const, bulkhead: 0 },
    }
    const stats = calculateHLGStats(battleship, design)
    expect(calculateVitalPartRatio(battleship, design)).toBeGreaterThan(0)
    expect(stats.armorDefense).toBe(58)
    expect(stats.deckDefense).toBe(20)
    expect(stats.armorWeight).toBeGreaterThan(0)
    expect(['集中防御', '完全防御']).toContain(stats.defenseScheme)
  })

  it('converts each occupied weapon slot to a combat template', () => {
    const design = defaultHLGDesign(battleship)
    const loadout = hlgDesignToLoadout(battleship, design)
    const occupiedSlots = new Set(design.components.flatMap(component => HLG_PART_BY_ID[component.partId]?.type && component.weaponSlot != null ? [component.weaponSlot] : []))
    expect(loadout).toHaveLength(occupiedSlots.size)
    expect(loadout.every(weapon => weapon.instanceId && weapon.mount)).toBe(true)
  })

  it('groups multiple mounts under one fixed weapon slot', () => {
    const base = defaultHLGDesign(battleship)
    const gun = HLG_PART_BY_ID['part.weapon.weapon.gun.406mm.twin']!
    const extraWeapons = Array.from({ length: 3 }, (_, index) => ({
      ...makeComponent(gun, { c: hlgGridSpec(battleship).centerC, r: hlgGridSpec(battleship).topR + index * 8 }, 0, 0),
      instanceId: `test.weapon.${index}`,
    }))
    const design = { ...base, components: [...base.components.filter(component => !HLG_PART_BY_ID[component.partId]?.type), ...extraWeapons] }
    expect(validateHLGDesign(battleship, design)).not.toContain(`兵装スロットは${MAX_WEAPON_SLOTS}枠までです`)
    expect(hlgDesignToLoadout(battleship, design)).toHaveLength(1)
    expect(hlgDesignToLoadout(battleship, design)[0]!.mounts).toHaveLength(3)
  })

  it('migrates legacy slot assignments into freeform components', () => {
    const migrated = migrateLegacyDesignerState(battleship, {
      design: {
        s0: { weaponId: 'weapon.gun.406mm.twin', barrels: 2 },
        s1: { weaponId: 'weapon.gun.406mm.he', barrels: 2 },
      },
      layout: { slotCells: {} },
    })
    const rects = migrated.components
      .map(component => {
        const part = HLG_PART_BY_ID[component.partId]
        return part ? componentRect(component, part) : null
      })
      .filter(Boolean)
    expect(migrated.components.some(component => component.partId === 'part.weapon.weapon.gun.406mm.twin')).toBe(true)
    expect(rects.length).toBeGreaterThan(0)
  })
})
