import { aircraftStations } from '../game/rendering/yamato-stern'
import { BLENDER_REFERENCE_LENGTH } from '../game/rendering/blender-battleship'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { HLG_PART_BY_ID, componentRect, type HLGDesign } from './hlg-system'
import { designerLayerForPart } from './design-placement'
import { PartPlanDrawing } from './PartDrawing'
import { DRAWING_LENGTH, drawingFrame, deckDrawing, timberLines, hullDrawing, partDrawing } from './drawing-frame'

/** The SVG extends beyond the editable grid to include the bow, stern and deck edges. */
export function HullPlanOutline({ hull, design, selectedId, showMachinery }: { hull: HullCatalogEntry; design: HLGDesign; selectedId: string | null; showMachinery: boolean }) {
  const frame = drawingFrame(hull)
  const { left, width, height, pitch, across, beam, metre } = frame
  const ruler = 20 * metre
  const fittings = deckDrawing(frame, design)
  return <svg className="sd-hull-plan-outline" viewBox={`${left} ${-height / 2} ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
    <path d={hullDrawing(frame).plan} transform="translate(500 0)" stroke="#8abac2" strokeWidth=".55" fill="none" />
    {frame.model.shape === 'battleship' && <path d={timberLines()} transform="translate(500 0)" fill="none" stroke="#89b7c1" opacity=".32" strokeWidth=".48" />}
    <path d={fittings.plan} transform="translate(500 0)" fill="none" stroke="#afd3d7" strokeWidth=".55" />
    {fittings.aviation && <g transform={`translate(500 0) scale(${DRAWING_LENGTH / BLENDER_REFERENCE_LENGTH})`} fill="#0c2b36" stroke="#afd3d7" strokeWidth=".009">
      {aircraftStations.map(({ x, z }) => <g key={x} transform={`translate(${x} ${z})`}>
        <ellipse cx="-.041" rx=".067" ry=".31" />
        <ellipse cx=".201" rx=".038" ry=".113" />
        <ellipse rx=".264" ry=".039" />
        <ellipse cx="-.023" rx=".088" ry=".024" />
        <path d="M-.27 -.06v.12M-.2 -.032v.064M.18 0h.062" />
      </g>)}
    </g>}
    <g transform={`translate(20 ${beam / 2 + 19})`}>
      <path d={`M0 -4v8m0 -4h${ruler}m0 -4v8M${ruler / 2} -2v4`} stroke="#b3d7d9" />
      <text x={ruler + 8} y="4" fill="#b3d7d9" fontSize="11">20 m</text>
    </g>
    {design.components.map(component => {
      const part = HLG_PART_BY_ID[component.partId]
      if (!part || !showMachinery) return null
      const { x, y } = frame.origin(component)
      if (designerLayerForPart(part) !== 'internal') {
        const selected = component.instanceId === selectedId
        return <path key={component.instanceId} d={partDrawing(frame, component, part).plan} transform={`translate(${x} ${y})`}
          fill="none" stroke={selected ? '#fff6b2' : part.type ? '#f3d672' : '#afd3d7'} strokeWidth={selected ? 1.25 : .7} />
      }
      const rect = componentRect(component, part)
      return <svg aria-hidden="true" className="sd-machinery-underlay" key={component.instanceId} x={x - rect.h * pitch / 2} y={y - rect.w * across / 2} width={rect.h * pitch} height={rect.w * across}>
        <PartPlanDrawing part={part} rotation={component.rotation} />
      </svg>
    })}
  </svg>
}
