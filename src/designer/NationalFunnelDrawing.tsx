import { funnelShape } from '../game/data/funnel-shape'
import type { HLGPartDefinition } from './hlg-system'

type Props = { part: HLGPartDefinition }
const coord = (value: number) => 50 + 100 * value

export function FunnelPlan({ part }: Props) {
  const shape = funnelShape(part.partId)
  if (!shape) return null
  const { rings, dividers, pipes } = shape
  const rim = rings.at(-1)!.outline
  const center = (rim[0]![0] + rim[rim.length / 2]![0]) / 2
  const radius = rim[0]![0] - center
  const breadth = Math.max(...rim.map(([, z]) => z))
  return <g fill="none">
    {[rings[0]!, rings.at(-2)!, rings.at(-1)!].map(({ y, outline }) =>
      <polygon key={y} className={y === 1 ? 'sd-fitting-outline' : undefined}
        points={outline.map(([x, z]) => [coord(x), coord(z)]).join(' ')} />)}
    <polygon points={rim.map(([x, z]) => [coord(center + (x - center) * .8), coord(z * .8)]).join(' ')} />
    {Array.from({ length: dividers }, (_, i) => {
      const x = coord(center + radius * .8 * (2 * (i + 1) / (dividers + 1) - 1))
      return <line key={i} x1={x} y1={coord(-breadth * .8)} x2={x} y2={coord(breadth * .8)} />
    })}
    {[-1, 1].map(side => Array.from({ length: pipes }, (_, i) =>
      <circle key={side + ':' + i} cx={50 + 10 * (i - (pipes - 1) / 2)} cy={50 + side * 44} r={3} />))}
  </g>
}

export function FunnelElevation({ part }: Props) {
  const shape = funnelShape(part.partId)
  if (!shape) return null
  const { height, rings, bandHeights, pipes } = shape
  const sections = rings.map(({ y, outline }) => {
    const xs = outline.map(([x]) => 50 + x * 94 / height)
    return { y, left: Math.min(...xs), right: Math.max(...xs) }
  })
  const top = (y: number) => 97 - 94 * y
  const leftEdge = sections.map(s => [s.left, top(s.y)])
  const rightEdge = sections.map(s => [s.right, top(s.y)])
  return <g fill="none">
    <polygon className="sd-fitting-outline" points={[...leftEdge, ...rightEdge.reverse()].join(' ')} />
    {[...bandHeights, sections.at(-2)!.y].map(y => {
      const i = sections.findIndex(section => section.y >= y)
      const a = sections[i - 1]!, b = sections[i]!
      const t = (y - a.y) / (b.y - a.y)
      return <line key={y} y1={top(y)} y2={top(y)}
        x1={a.left + t * (b.left - a.left)} x2={a.right + t * (b.right - a.right)} />
    })}
    {Array.from({ length: pipes }, (_, i) =>
      <polyline key={i} points={sections.slice(0, -2).map(({ left, right, y }) =>
        [left + (.34 + i * .15) * (right - left), top(y)]).join(' ')} />)}
  </g>
}
