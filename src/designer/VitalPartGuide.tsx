import { CONCENTRATED_LIMIT, isVitalPart, vitalPartGuide } from './hlg-armor'
import type { HLGDesign, HLGGridSpec, HLGPartDefinition } from './hlg-types'

export function VitalPartBadge({ part }: { part: HLGPartDefinition | null | undefined }) {
  const vital = !part || isVitalPart(part)
  return <span className="sd-vp-badge" data-vital={vital}
    title={!part ? '水色のひし形は重要区画（VP）の対象設備です' : vital ? 'この設備の前後端が重要区画（VP）の計算に含まれます' : 'この設備の位置は重要区画（VP）の長さに影響しません'}>
    {vital ? 'VP対象' : 'VP対象外'}
  </span>
}

export function VitalPartGuide({ spec, components }: { spec: HLGGridSpec; components: HLGDesign['components'] }) {
  const { vp, limit, start } = vitalPartGuide(spec, components)
  const excess = vp.length - limit
  // Row zero is the bow, on the right of the plan.
  const interval = (row: number, length: number) => ({
    right: `${row * 100 / spec.rows}%`, width: `${length * 100 / spec.rows}%`,
  })
  return <div className="sd-vp-guide" data-over={excess > 0}>
    <span className="sd-vp-label">
      集中防御<span>の目安</span> {limit}マス<span>（{CONCENTRATED_LIMIT}%未満）</span>
      {vp.length > 0 && <strong>VP {vp.length}マス<span> · {excess > 0 ? `あと${excess}マス短縮` : '集中防御'}</span></strong>}
    </span>
    {vp.length > 0 && <div className="sd-vp-span" style={interval(vp.fore, vp.length)} />}
    <div className="sd-vp-range" style={interval(start, limit)} />
  </div>
}
