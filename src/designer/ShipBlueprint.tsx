import { PartOutline } from './PartOutline'
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { drawingOrder, sideDragCell, type ComponentMovePreview } from './design-preview'
import { PartElevation } from './PartDrawing'
import { normalizedMountHeight } from '../game/data/gun-mount-geometry'
import { DRAWING_HEIGHT, drawingFrame, deckDrawing, hullDrawing, partDrawing } from './drawing-frame'
import { hullMetres } from '../game/data/ship-dimensions'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { HLG_PART_BY_ID, mountedWeight, placementRotation, turretRing, type HLGDesign, type HLGCell, type HLGComponentInstance, type HLGPartDefinition } from './hlg-system'
import { componentSelection } from './grid-selection'
import { inDesignArea } from './design-area'
import { designerLayerForPart } from './design-placement'

export { PartSymbol } from './PartDrawing'

function sideSelection(frame: ReturnType<typeof drawingFrame>, component: HLGComponentInstance, part: HLGPartDefinition) {
  const { x, deck } = frame.origin(component)
  const { top, h, rise } = componentSelection(component, part, frame.hull)
  const width = h * frame.pitch
  const left = (component.cell.r + .5 - top - h) * frame.pitch
  const internal = designerLayerForPart(part) === 'internal'
  const mountHeight = normalizedMountHeight(component.mountHeight)
  const height = internal ? 5 * frame.metre : Math.max(12, 4 * frame.metre, rise * frame.metre)
  const y = internal ? frame.waterline - height / 2 : deck - height - mountHeight * frame.metre
  return { x, deck, left, width, y, height, internal, mountHeight }
}

/** A longitudinal projection of the same component cells edited in the plan. */
export function ShipBlueprint({ legalCells, vacantCells, machinery, hull, design, refitSide, selectedId, onSelect, onMovePreview, onMove, onStartCopy, onCopy, placement, onPlace, planLayer, mateId }: {
  onStartCopy: (source: HLGComponentInstance) => void
  onCopy: (id: string, cell: HLGCell) => boolean
  mateId?: string
  placement?: HLGComponentInstance
  onPlace: (cell: HLGCell) => void
  planLayer: (node: SVGGElement | null) => void
  legalCells: ReadonlySet<number>
  vacantCells?: ReadonlySet<number>
  machinery: boolean
  refitSide?: string
  hull: HullCatalogEntry; design: HLGDesign; selectedId: string | null; onSelect: (id: string) => void
  onMovePreview?: (preview: ComponentMovePreview | null) => void
  onMove?: (id: string, cell: HLGCell) => boolean
}) {
  const svgRef = useRef<SVGSVGElement | null>(null)
  const dragRef = useRef<{ id: string; x: number; origin: HLGCell; cell: HLGCell; copying: boolean } | null>(null)
  const suppressDropClick = useRef(false)
  const frame = drawingFrame(hull)
  const fittings = deckDrawing(frame, design)
  const [pointerRow, setPointerRow] = useState<number | null>(null)
  const { spec, waterline, metre, pitch } = frame
  // The snowman rises above the normal mast limit. Keep the drag scale in sync with the viewBox.
  const headroom = frame.model.shape === 'yukimura' ? 215 : 0
  const drawingHeight = DRAWING_HEIGHT + headroom
  // Side drags keep the transverse position. For new parts project all available rows.
  const source = placement ?? design.components.find(c => c.instanceId === (dragRef.current?.id ?? selectedId))
  const track = placement ? undefined : dragRef.current?.origin.c ?? source?.cell.c
  const stations = new Set<number>()
  const columns = new Map<number, number>()
  const freeStations = new Set(Array.from(vacantCells ?? [], index => Math.floor(index / spec.cols)))
  for (const index of legalCells) {
    const r = Math.floor(index / spec.cols), c = index % spec.cols
    if (track !== undefined && c !== track) continue
    stations.add(r)
    const previous = columns.get(r)
    if (previous === undefined || Math.abs(c - spec.centerC) < Math.abs(previous - spec.centerC)) columns.set(r, c)
  }
  const target = (row: number) => {
    const r = !machinery || freeStations.has(row)
      ? [row, row - 1, row + 1, row - 2, row + 2].find(candidate => stations.has(candidate)) ?? row
      : row
    return { r, c: columns.get(r) ?? track ?? spec.centerC }
  }
  const rowAt = (clientX: number, clientY: number) => {
    const matrix = svgRef.current?.getScreenCTM()
    if (!matrix) return null
    const { x } = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse())
    const row = spec.rows - 1 - Math.floor((x - frame.left) / pitch)
    return row >= 0 && row < spec.rows ? row : null
  }
  const cell = pointerRow === null ? null : target(pointerRow)
  const part = source && HLG_PART_BY_ID[source.partId]
  const preview = source && part && cell ? { ...source, cell, rotation: placementRotation(spec, part, cell, source.rotation) } : null
  const movingAway = preview && !placement && !dragRef.current?.copying && preview.cell.r !== source?.cell.r
  const stationPath = (rows: Set<number>) => Array.from(rows, row =>
    `M${frame.left + (spec.rows - row - 1) * pitch} 260h${pitch}v6h${-pitch}Z`).join(' ')
  const size = hullMetres(hull.templateId, hull.shipType)
  const cancelMove = useCallback(() => { dragRef.current = null; setPointerRow(null); onMovePreview?.(null) }, [onMovePreview])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') cancelMove() }
    window.addEventListener('blur', cancelMove)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('blur', cancelMove); window.removeEventListener('keydown', onKey) }
  }, [cancelMove])
  const beginMove = (event: ReactPointerEvent<SVGGElement>, component: HLGComponentInstance) => {
    suppressDropClick.current = false
    if (event.button !== 0 || !onMove || (placement && !event.ctrlKey)) return
    setPointerRow(null)
    event.preventDefault()
    onSelect(component.instanceId)
    dragRef.current = { id: component.instanceId, x: event.clientX, origin: { ...component.cell }, cell: { ...component.cell }, copying: event.ctrlKey }
    if (event.ctrlKey) onMovePreview?.({ instanceId: component.instanceId, cell: component.cell, copying: true, hidden: true })
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const updateMove = (event: ReactPointerEvent<SVGGElement>) => {
    const drag = dragRef.current, rect = svgRef.current?.getBoundingClientRect()
    if (!drag || !rect) return
    if (event.ctrlKey && !drag.copying) {
      drag.copying = true
      onMovePreview?.({ instanceId: drag.id, cell: drag.origin, copying: true, hidden: true })
    }
    if (drag.cell.r === drag.origin.r && Math.abs(event.clientX - drag.x) < 5) return
    const cell = sideDragCell(drag.origin, event.clientX - drag.x, rect.width, rect.height, spec.rows, pitch, drawingHeight, frame.drawingWidth)
    setPointerRow(cell.r)
    if (drag.copying) {
      drag.cell = cell.r === drag.origin.r ? cell : target(cell.r)
      return
    }
    if (cell.r === drag.origin.r) {
      drag.cell = cell
      onMovePreview?.(null)
      return
    }
    cell.r = target(cell.r).r
    if (cell.r === drag.cell.r) return
    drag.cell = cell
    onMovePreview?.(stations.has(cell.r) ? { instanceId: drag.id, cell } : null)
  }
  const finishMove = (event: ReactPointerEvent<SVGGElement>) => {
    const drag = dragRef.current
    if (!drag) return
    updateMove(event)
    dragRef.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    if (drag.copying) {
      suppressDropClick.current = true
      if (drag.cell.r === drag.origin.r && source) onStartCopy(source)
      else if (stations.has(drag.cell.r)) onCopy(drag.id, drag.cell)
    } else if (drag.cell.r !== drag.origin.r && stations.has(drag.cell.r) && onMove) {
      suppressDropClick.current = onMove(drag.id, drag.cell)
    }
    onMovePreview?.(null)
  }
  return <section className="sd-blueprint" aria-label="艦船側面図">
    <div className="sd-drawing-caption"><span>SIDE ELEVATION / 側面図</span><span>← 艦尾　　艦首 →</span></div>
    <svg ref={svgRef} viewBox={`0 ${-headroom} ${frame.drawingWidth} ${drawingHeight}`} role="group" aria-label={`${hull.name}の側面配置図`}
      onPointerMove={event => {
        if (!source || dragRef.current || event.buttons) return
        setPointerRow(rowAt(event.clientX, event.clientY))
      }}
      onPointerLeave={() => { if (!dragRef.current) setPointerRow(null) }}
      onClick={event => {
        if (!source || !event.detail) return
        const row = rowAt(event.clientX, event.clientY)
        if (row !== null) {
          const destination = target(row)
          if (stations.has(destination.r)) {
            event.stopPropagation()
            onPlace(destination)
          }
        }
      }}>
      <path d={hullDrawing(frame).side} transform={`translate(500 ${waterline})`} fill="none" stroke="#89b7c1" strokeWidth=".6" />
      {frame.model.shape === 'battleship' && <g transform={`translate(0 ${waterline})`} stroke="#89b7c1" strokeWidth=".65" fill="none">
        <path d="M40 -4H955L968 -14M105 -5V-19H211V-5M218 -5L290 -12H733L805 -6" opacity=".7" />
        <path d="M38 -13H99M223 -15H741M750 -12H932" strokeDasharray="1.1 10" strokeWidth="1.55" strokeLinecap="round" />
        <path d="M751 -22L931 -28M757 -19L932 -25M120 -4v-14m14 14v-14m14 14v-14m14 14v-14m14 14v-14m14 14v-14" opacity=".65" />
      </g>}
      <g transform={`translate(500 ${waterline})`} fill="none" stroke="#afd3d7">
        <path d={fittings.side} strokeWidth=".55" />
        <path d={fittings.aerials} strokeWidth=".26" />
      </g>
      {refitSide && <path data-refit-view="side" d={refitSide} transform={`translate(500 ${waterline})`} fill="none" stroke="#7ce6db" strokeWidth=".85" pointerEvents="none" />}
      <path d={`M10 ${waterline}H990`} stroke="#6ed3fc" strokeDasharray="8 4" />
      {freeStations.size > 0 && <path className="sd-free-stations" pointerEvents="none" d={stationPath(freeStations)}
        fill="#339b75" stroke="#073b4759" strokeWidth=".8" shapeRendering="crispEdges" />}
      {stations.size > 0 && <path className="sd-placement-stations" pointerEvents="none" d={stationPath(stations)}
        fill="#51efa1" stroke="#073b4759" strokeWidth=".8" shapeRendering="crispEdges" />}
      {drawingOrder(design, selectedId).map(component => {
        const part = HLG_PART_BY_ID[component.partId]
        if (!part || part.category === 'aux') return null
        const { x, deck, left, width, y, height, internal, mountHeight } = sideSelection(frame, component, part)
        const ring = turretRing(component, part)
        const selected = component.instanceId === selectedId || component.instanceId === mateId
        const active = inDesignArea(part.category, machinery)
        const controls = active ? {
          role: 'button', tabIndex: 0, 'aria-label': `${part.name}を選択`,
          onClick: (event: React.MouseEvent) => {
            if (suppressDropClick.current && event.detail) {
              suppressDropClick.current = false
              event.stopPropagation()
              return
            }
            if (placement && event.detail) return
            event.stopPropagation()
            onSelect(component.instanceId)
          },
          onPointerDown: (event: ReactPointerEvent<SVGGElement>) => beginMove(event, component),
          onPointerMove: updateMove, onPointerUp: finishMove, onPointerCancel: cancelMove, onLostPointerCapture: cancelMove,
          onKeyDown: (event: React.KeyboardEvent) => {
            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(component.instanceId) }
          },
        } : { 'aria-hidden': true, opacity: .35 }
        return <g key={component.instanceId} className={active ? 'sd-blueprint-part' : 'sd-blueprint-context'} data-selected={selected} {...controls}
          stroke={selected ? '#fff6b2' : internal ? '#cd8375' : '#d7bf62'} strokeWidth={selected ? 2.2 : 1}>
          <rect className="sd-blueprint-hitbox" x={x + left} y={y} width={width} height={height} fill="transparent" stroke={selected && !movingAway ? '#fff0a1' : 'none'} strokeDasharray="3 2" strokeWidth=".7" pointerEvents="all" />
          <title>{`${part.name} / ${mountedWeight(part, component.barrels)}t / 砲台高 ${mountHeight}m`}</title>
          {ring && <g data-turret-ring="side" transform={`translate(${x} ${deck})`} pointerEvents="none"
            stroke={selected ? '#fff5be' : '#e3ad60'} strokeWidth=".85" fill="#d4933826">
            <rect x={-ring.h * pitch / 2} width={ring.h * pitch} height={waterline - deck + metre} />
            <path d={`M0 0V${waterline - deck + metre} M${-ring.h * pitch / 2} 3h${ring.h * pitch}`} strokeDasharray="3 2" />
          </g>}
          {internal ? <g transform={`translate(${x - width / 2} ${y}) scale(${width / 100} ${height / 100})`} className="sd-part-elevation" data-category={part.category}>
            <PartElevation part={part} />
          </g> : <PartOutline lines={partDrawing(frame, component, part)} view="side"
            transform={`translate(${x} ${deck})`} category={part.category} selected={selected} />}
          {mountHeight > 0 && <text x={x} y={y - 14} textAnchor="middle" stroke="none" fill="#f4dfa1" fontSize="10">+{mountHeight}m</text>}
        </g>
      })}
      <path d="M20 270v10m0-5H980m0-5v10" stroke="#638c90" fill="none" />
      {frame.model.shape !== 'yukimura' && <text x="500" y="292" textAnchor="middle" fill="#bad6d8" fontSize="11">全長 {size.length} m ／ 全幅 {size.beam} m ／ 喫水 {size.draft} m</text>}
      <g ref={planLayer} pointerEvents="none" aria-hidden="true" />
      {preview && <SideGhost frame={frame} component={preview} valid={stations.has(preview.cell.r)} />}
    </svg>
  </section>
}

export function SideGhost({ frame, component, valid }: {
  frame: ReturnType<typeof drawingFrame>; component: HLGComponentInstance; valid: boolean
}) {
  const part = HLG_PART_BY_ID[component.partId]!
  const { x, deck, left, width, y, height, internal } = sideSelection(frame, component, part)
  const lines = !internal && partDrawing(frame, component, part)
  return <g className="sd-side-ghost" data-valid={valid} pointerEvents="none" aria-hidden="true"
    transform={`translate(${x} 0)`} stroke="currentColor" fill="none">
    <rect x={left} y={y} width={width} height={height} fill="#041a22bb" strokeDasharray={valid ? undefined : '3 2'} />
    {lines ? <path d={lines.side + (lines.battery?.side ?? '')} transform={`translate(0 ${deck})`} vectorEffect="non-scaling-stroke" />
      : <g transform={`translate(${-width / 2} ${y}) scale(${width / 100} ${height / 100})`} className="sd-part-elevation"><PartElevation part={part} /></g>}
  </g>
}
