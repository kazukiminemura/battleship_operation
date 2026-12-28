import { useId } from 'react'
import { drawingOrder } from './design-preview'
import { aircraftStations } from '../game/rendering/yamato-stern'
import { BLENDER_REFERENCE_LENGTH } from '../game/rendering/blender-battleship'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { HLG_PART_BY_ID, componentRect, turretRing, type HLGDesign } from './hlg-system'
import { designerLayerForPart } from './design-placement'
import { PartPlanDrawing } from './PartDrawing'
import { PartOutline } from './PartOutline'
import { DRAWING_LENGTH, drawingFrame, deckDrawing, timberLines, hullDrawing, partDrawing } from './drawing-frame'

/** The SVG extends beyond the editable grid to include the bow, stern and deck edges. */
export function HullPlanOutline({ hull, design, refitPlan, selectedId, showMachinery }: { hull: HullCatalogEntry; design: HLGDesign; refitPlan?: string; selectedId: string | null; showMachinery: boolean }) {
  const frame = drawingFrame(hull)
  const { left, width, height, pitch, across, beam, metre } = frame
  const ruler = 20 * metre
  const fittings = deckDrawing(frame, design)
  const grid = useId()
  const outline = hullDrawing(frame)
  const viewBox = `${left} ${-height / 2} ${width} ${height}`
  return <>
    <svg className="sd-hull-plan-outline" viewBox={viewBox} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <pattern id={grid} patternUnits="userSpaceOnUse" x={left - 500} y={-height / 2} width={pitch} height={across}>
          <path d={`M0 ${across}V0H${pitch}`} stroke="#88bfd4" strokeOpacity=".45" strokeWidth="1.6" fill="none" />
        </pattern>
      </defs>
      <path className="sd-plan-grid" d={outline.silhouette} transform="translate(500 0)" fill={`url(#${grid})`} />
      <path d={outline.plan} transform="translate(500 0)" stroke="#8abac2" strokeWidth=".55" fill="none" />
      {frame.model.shape === 'battleship' && <path d={timberLines()} transform="translate(500 0)" fill="none" stroke="#89b7c1" opacity=".32" strokeWidth=".48" />}
      <path d={fittings.plan} transform="translate(500 0)" fill="none" stroke="#afd3d7" strokeWidth=".55" />
      {refitPlan && <path data-refit-view="plan" d={refitPlan} transform="translate(500 0)" fill="none" stroke="#7ce6db" strokeWidth=".85" pointerEvents="none" />}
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
    </svg>
    <svg className="sd-hull-plan-outline sd-plan-equipment" viewBox={viewBox} preserveAspectRatio="none" aria-hidden="true">
      {drawingOrder(design, selectedId).map(component => {
        const part = HLG_PART_BY_ID[component.partId]
        if (!part || part.category === 'aux') return null
        const { x, y } = frame.origin(component)
        if (!showMachinery) {
          const ring = turretRing(component, part)
          if (!ring) return null
          const rx = ring.h * pitch / 2, ry = ring.w * across / 2
          return <g key={component.instanceId} data-turret-ring="plan" transform={`translate(${x} ${y})`}
            stroke="#ffbd70" strokeWidth="1" fill="#d98c302b">
            <rect x={-rx} y={-ry} width={2 * rx} height={2 * ry} strokeDasharray="3 2" />
            <ellipse rx={rx} ry={ry} />
            <ellipse rx={rx * .55} ry={ry * .55} />
          </g>
        }
        if (designerLayerForPart(part) !== 'internal') {
          const selected = component.instanceId === selectedId
          return <PartOutline key={component.instanceId} lines={partDrawing(frame, component, part)} view="plan"
            transform={`translate(${x} ${y})`} category={part.category} selected={selected} />
        }
        const rect = componentRect(component, part)
        return <svg aria-hidden="true" className="sd-machinery-underlay" key={component.instanceId} x={x - rect.h * pitch / 2} y={y - rect.w * across / 2} width={rect.h * pitch} height={rect.w * across}>
          <PartPlanDrawing part={part} rotation={component.rotation} />
        </svg>
      })}
    </svg>
  </>
}
