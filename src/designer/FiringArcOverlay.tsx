import { weaponBearing } from '../game/data/gun-mount-geometry'
import { drawingFrame } from './drawing-frame'
import { cellToMount } from './gun-clearance'
import type { HLGComponentInstance, HLGPartDefinition } from './hlg-system'
import { mountedFiringArc, firingArcLabel, type FiringArc } from '../game/simulation/firing-arcs'

export function FiringArcOverlay({
  component,
  part,
  frame,
  blockers,
}: {
  blockers?: { direction: string; target: { component: HLGComponentInstance } }[]
  component: HLGComponentInstance
  part: HLGPartDefinition
  frame: ReturnType<typeof drawingFrame>
}) {
  if (!part.type) return null
  const mount = cellToMount(component.cell.c, component.cell.r, frame.spec)
  const id = part.partId.replace('part.weapon.', '')
  const bearing = weaponBearing(id, component.rotation)
  const arc = mountedFiringArc(id, part.type, { mount, rotation: component.rotation })
  const { x: cx, y: cy } = frame.origin(component)
  const arcRadius = 65
  const safePath = arcPath(cx, cy, arcRadius, arc)
  const dangerPath = circlePath(cx, cy, arcRadius)
  return (
    <svg className="sd-hlg-arc-overlay" viewBox={`${frame.left} ${-frame.height / 2} ${frame.width} ${frame.height}`} aria-hidden="true">
      <path d={dangerPath} className="sd-hlg-arc-danger" />
      <path d={safePath} className="sd-hlg-arc-safe" />
      <path d={safePath} className="sd-hlg-arc-line" />
      <path transform={`translate(${cx} ${cy}) rotate(${bearing})`} d="M48 -5 L60 0 L48 5 Z" fill="#fff0aa" stroke="#132932" />
      {blockers?.map(({ direction, target }) => {
        const end = frame.origin(target.component)
        const line = direction === '左舷' || direction === '右舷' ? `V${end.y}` : `H${end.x}`
        return <path key={target.component.instanceId} data-blocked-line="" d={`M${cx} ${cy} ${line}`} stroke="#ff8467" strokeWidth="2.5" strokeDasharray="5 3" />
      })}
      <circle cx={cx} cy={cy} r="2" className="sd-hlg-arc-origin" />
      <text x={cx + 8} y={cy - 10} className="sd-hlg-arc-label">{firingArcLabel(arc)}</text>
    </svg>
  )
}

function arcPath(cx: number, cy: number, radius: number, arc: FiringArc): string {
  if (arc.width >= Math.PI * 2 - 0.001) {
    return circlePath(cx, cy, radius)
  }
  const start = arc.center - arc.width / 2
  const end = arc.center + arc.width / 2
  const p1 = arcPoint(cx, cy, radius, start)
  const p2 = arcPoint(cx, cy, radius, end)
  const large = arc.width > Math.PI ? 1 : 0
  return `M ${cx} ${cy} L ${p1.x} ${p1.y} A ${radius} ${radius} 0 ${large} 1 ${p2.x} ${p2.y} Z`
}

function circlePath(cx: number, cy: number, radius: number): string {
  return [
    `M ${cx} ${cy}`,
    `m ${-radius} 0`,
    `a ${radius} ${radius} 0 1 0 ${radius * 2} 0`,
    `a ${radius} ${radius} 0 1 0 ${-radius * 2} 0`,
    'Z',
  ].join(' ')
}

function arcPoint(cx: number, cy: number, radius: number, angle: number): { x: number; y: number } {
  return {
    x: cx + Math.cos(angle) * radius,
    y: cy + Math.sin(angle) * radius,
  }
}
