import type { partDrawing } from './drawing-frame'

export function PartOutline({ lines, view, transform, weapon, selected }: {
  lines: ReturnType<typeof partDrawing>; view: 'plan' | 'side'; transform: string; weapon: boolean; selected: boolean
}) {
  const yellow = '#ffda42'
  return <g data-selected-part={selected || undefined} transform={transform} fill="none" strokeWidth={selected ? 1.25 : .7}>
    <path d={lines[view]} stroke={weapon ? yellow : selected ? '#fff6b2' : '#afd3d7'} />
    {lines.battery && <path data-battery="auto-aa" d={lines.battery[view]} stroke={yellow}>
      <title>自動迎撃する高角砲・機銃</title>
    </path>}
  </g>
}
