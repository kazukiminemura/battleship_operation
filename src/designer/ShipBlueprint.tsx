import { PartOutline } from './PartOutline'
import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { sideDragCell, type ComponentMovePreview } from './design-preview'
import { PartElevation } from './PartDrawing'
import { normalizedMountHeight } from '../game/data/gun-mount-geometry'
import { DRAWING_HEIGHT, drawingFrame, deckDrawing, hullDrawing, partDrawing } from './drawing-frame'
import { hullMetres } from '../game/data/ship-dimensions'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { HLG_PART_BY_ID, mountedWeight, rotateFootprint, turretRing, type HLGDesign, type HLGCell, type HLGComponentInstance } from './hlg-system'
import { isMachinery } from './design-area'
import { designerLayerForPart } from './design-placement'

export { PartSymbol } from './PartDrawing'

/** A longitudinal projection of the same component cells edited in the plan. */
export function ShipBlueprint({ legalCells, machinery, hull, design, refitSide, selectedId, onSelect, onMovePreview, onMove }: {
  legalCells: ReadonlySet<number>
  machinery: boolean
  refitSide?: string
  hull: HullCatalogEntry; design: HLGDesign; selectedId: string | null; onSelect: (id: string) => void
  onMovePreview?: (preview: ComponentMovePreview | null) => void
  onMove?: (id: string, cell: HLGCell) => boolean
}) {
  const svgRef = useRef<SVGSVGElement | null>(null)
  const dragRef = useRef<{ id: string; x: number; origin: HLGCell; cell: HLGCell } | null>(null)
  const frame = drawingFrame(hull)
  const { spec, waterline, metre, pitch } = frame
  // Side drags keep the transverse position. For new parts project all available rows.
  const track = selectedId && (dragRef.current?.origin.c ?? design.components.find(c => c.instanceId === selectedId)?.cell.c)
  const stations = new Set<number>()
  for (const index of legalCells) {
    if (typeof track !== 'number' || index % spec.cols === track) stations.add(Math.floor(index / spec.cols))
  }
  const size = hullMetres(hull.templateId, hull.shipType)
  const cancelMove = useCallback(() => { dragRef.current = null; onMovePreview?.(null) }, [onMovePreview])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') cancelMove() }
    window.addEventListener('blur', cancelMove)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('blur', cancelMove); window.removeEventListener('keydown', onKey) }
  }, [cancelMove])
  const beginMove = (event: ReactPointerEvent<SVGGElement>, component: HLGComponentInstance) => {
    if (event.button !== 0 || !onMove) return
    event.preventDefault()
    onSelect(component.instanceId)
    dragRef.current = { id: component.instanceId, x: event.clientX, origin: { ...component.cell }, cell: { ...component.cell } }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const updateMove = (event: ReactPointerEvent<SVGGElement>) => {
    const drag = dragRef.current, rect = svgRef.current?.getBoundingClientRect()
    if (!drag || !rect) return
    if (drag.cell.r === drag.origin.r && Math.abs(event.clientX - drag.x) < 5) return
    const cell = sideDragCell(drag.origin, event.clientX - drag.x, rect.width, rect.height, spec.rows, pitch, DRAWING_HEIGHT)
    if (cell.r === drag.origin.r) {
      drag.cell = cell
      onMovePreview?.(null)
      return
    }
    for (const offset of [0, -1, 1, -2, 2]) {
      if (stations.has(cell.r + offset)) {
        cell.r += offset
        break
      }
    }
    drag.cell = cell
    onMovePreview?.(stations.has(cell.r) ? { instanceId: drag.id, cell } : null)
  }
  const finishMove = (event: ReactPointerEvent<SVGGElement>) => {
    const drag = dragRef.current
    if (!drag) return
    updateMove(event)
    dragRef.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    if (drag.cell.r !== drag.origin.r && stations.has(drag.cell.r)) onMove?.(drag.id, drag.cell)
    onMovePreview?.(null)
  }
  return <section className="sd-blueprint" aria-label="艦船側面図">
    <div className="sd-drawing-caption"><span>SIDE ELEVATION / 側面図</span><span>← 艦尾　　艦首 →</span></div>
    <svg ref={svgRef} viewBox={`0 0 1000 ${DRAWING_HEIGHT}`} role="group" aria-label={`${hull.name}の側面配置図`}>
      <path d={hullDrawing(frame).side} transform={`translate(500 ${waterline})`} fill="none" stroke="#89b7c1" strokeWidth=".6" />
      {frame.model.shape === 'battleship' && <g transform={`translate(0 ${waterline})`} stroke="#89b7c1" strokeWidth=".65" fill="none">
        <path d="M40 -4H955L968 -14M105 -5V-19H211V-5M218 -5L290 -12H733L805 -6" opacity=".7" />
        <path d="M38 -13H99M223 -15H741M750 -12H932" strokeDasharray="1.1 10" strokeWidth="1.55" strokeLinecap="round" />
        <path d="M751 -22L931 -28M757 -19L932 -25M120 -4v-14m14 14v-14m14 14v-14m14 14v-14m14 14v-14m14 14v-14" opacity=".65" />
      </g>}
      <path d={deckDrawing(frame, design).side} transform={`translate(500 ${waterline})`} fill="none" stroke="#afd3d7" strokeWidth=".55" />
      {refitSide && <path data-refit-view="side" d={refitSide} transform={`translate(500 ${waterline})`} fill="none" stroke="#7ce6db" strokeWidth=".85" pointerEvents="none" />}
      <path d={`M10 ${waterline}H990`} stroke="#6ed3fc" strokeDasharray="8 4" />
      {design.components.map(component => {
        const part = HLG_PART_BY_ID[component.partId]
        if (!part || part.category === 'aux') return null
        const footprint = rotateFootprint(part.footprint, component.rotation)
        const { x, deck } = frame.origin(component)
        const width = footprint.h * pitch
        const ring = turretRing(component, part)
        const internal = designerLayerForPart(part) === 'internal'
        const mountHeight = normalizedMountHeight(component.mountHeight)
        const height = internal ? 5 * metre : Math.max(12, 4 * metre)
        const y = internal ? waterline - height / 2 : deck - height - mountHeight * metre
        const selected = component.instanceId === selectedId
        const active = isMachinery(part.category) === machinery
        const controls = active ? {
          role: 'button', tabIndex: 0, 'aria-label': `${part.name}を選択`,
          onClick: () => onSelect(component.instanceId),
          onPointerDown: (event: ReactPointerEvent<SVGGElement>) => beginMove(event, component),
          onPointerMove: updateMove, onPointerUp: finishMove, onPointerCancel: cancelMove, onLostPointerCapture: cancelMove,
          onKeyDown: (event: React.KeyboardEvent) => {
            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(component.instanceId) }
          },
        } : { 'aria-hidden': true, opacity: .35 }
        return <g key={component.instanceId} className={active ? 'sd-blueprint-part' : 'sd-blueprint-context'} data-selected={selected} {...controls}
          stroke={selected ? '#fff6b2' : internal ? '#cd8375' : '#d7bf62'} strokeWidth={selected ? 2.2 : 1}>
          <rect className="sd-blueprint-hitbox" x={x - width / 2} y={y} width={width} height={height} fill="transparent" stroke={selected ? '#fff0a1' : 'none'} strokeDasharray="3 2" strokeWidth=".7" pointerEvents="all" />
          <title>{`${part.name} / ${mountedWeight(part, component.barrels)}t / 砲台高 ${mountHeight}m`}</title>
          {ring && <g data-turret-ring="side" transform={`translate(${x} ${deck})`} pointerEvents="none"
            stroke={selected ? '#fff5be' : '#e3ad60'} strokeWidth=".85" fill="#d4933826">
            <rect x={-ring.h * pitch / 2} width={ring.h * pitch} height={waterline - deck + metre} />
            <path d={`M0 0V${waterline - deck + metre} M${-ring.h * pitch / 2} 3h${ring.h * pitch}`} strokeDasharray="3 2" />
          </g>}
          {internal ? <g transform={`translate(${x - width / 2} ${y}) scale(${width / 100} ${height / 100})`} className="sd-part-elevation" data-category={part.category}>
            <PartElevation part={part} />
          </g> : <PartOutline lines={partDrawing(frame, component, part)} view="side"
            transform={`translate(${x} ${deck})`} weapon={!!part.type} selected={selected} />}
          {mountHeight > 0 && <text x={x} y={y - 14} textAnchor="middle" stroke="none" fill="#f4dfa1" fontSize="10">+{mountHeight}m</text>}
        </g>
      })}
      {stations.size > 0 && <path className="sd-placement-stations" pointerEvents="none"
        d={Array.from(stations, row => `M${frame.left + (spec.rows - row - 1) * pitch} 263h${pitch * .92}`).join(' ')}
        stroke="#56f596" strokeWidth="6" />}
      <path d="M20 270v10m0-5H980m0-5v10" stroke="#638c90" fill="none" />
      {frame.model.shape !== 'yukimura' && <text x="500" y="292" textAnchor="middle" fill="#bad6d8" fontSize="11">全長 {size.length} m ／ 全幅 {size.beam} m ／ 喫水 {size.draft} m</text>}
    </svg>
  </section>
}
