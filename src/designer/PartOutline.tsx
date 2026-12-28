import { isSharedDeckPart } from './design-area'
import type { HLGComponentCategory } from './hlg-system'
import type { partDrawing } from './drawing-frame'

export function PartOutline({ lines, view, transform, category, selected }: {
  lines: ReturnType<typeof partDrawing>; view: 'plan' | 'side'; transform: string; category: HLGComponentCategory; selected: boolean
}) {
  const yellow = '#ffda42'
  const equipment = category === 'weapon' || isSharedDeckPart(category)
  return <g data-outline={category} data-selected-part={selected || undefined} transform={transform} fill="none" strokeWidth={selected ? 1.25 : .7}>
    <path d={lines[view]} stroke={equipment ? yellow : selected ? '#fff6b2' : '#afd3d7'} />
    {lines.battery && <path data-battery="auto-aa" d={lines.battery[view]} stroke={yellow}>
      <title>自動迎撃する高角砲・機銃</title>
    </path>}
  </g>
}
