import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { PartShortcuts } from '../../src/designer/QuickDesign'
import { armamentPrice } from '../../src/designer/armament-cost'
import { calculateHLGStats, defaultHLGDesign, HLG_PART_BY_ID } from '../../src/designer/hlg-system'
import { hullById } from '../../src/game/data/hull-catalog'

it.each([3, 4])('shows the manual price for a %i-tube rack before the engine is fitted', barrels => {
  const hull = hullById.get('hull.destroyer.basic')!
  const rack = HLG_PART_BY_ID['part.weapon.weapon.torpedo.533mm.basic']!
  const design = defaultHLGDesign(hull)
  design.components = barrels === 3 ? [] : design.components
    .filter(c => c.partId === rack.partId)
    .map(c => ({ ...c, barrels }))
  const stats = calculateHLGStats(hull, design)
  expect(stats.canDeploy).toBe(false)
  const html = renderToStaticMarkup(createElement(PartShortcuts, {
    hull, design, stats, machinery: false, areaParts: [rack], selectedId: null,
    onPick: vi.fn(), onAddPart: vi.fn(), automaticCell: () => null, feedback: '', onAdd: vi.fn(),
  }))
  expect(html.match(/aria-label="魚雷を配置" aria-description="([^"]+)"/)?.[1])
    .toBe('単価 ' + armamentPrice(rack, barrels))
})
