import { placementTargets, COPY_PREVIEW_ID, type ComponentMovePreview } from './design-preview'
import { drawingFrame, partDrawing } from './drawing-frame'
import { gunObstructions } from './gun-obstructions'
import { HullPlanOutline } from './HullPlanOutline'
import { PartPlanDrawing } from './PartDrawing'
import { createPortal } from 'react-dom'
import { isGunMount, normalizedMountHeight } from '../game/data/gun-mount-geometry'
import { GunBarrelOverlay } from './GunBarrelOverlay'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { PartSymbol, SideGhost } from './ShipBlueprint'
import { designerLayerForPart, placementMate, MIRROR_PREVIEW_ID } from './design-placement'
import { getHullsByClass } from './data'
import {
  HLG_PART_BY_ID,
  slotBarrels,
  componentRect,
  hlgCellIsInsideHull,
  hlgCellZones,
  hlgGridSpec,
  placementRotation,
  rotateFootprint,
  type HLGCell,
  type HLGComponentInstance,
  type HLGDesign,
  type HLGPartDefinition,
  type HLGRotation,
} from './hlg-system'
import { inDesignArea, isSharedDeckPart } from './design-area'
import { FiringArcOverlay } from './FiringArcOverlay'
import { componentAtCell, clamp } from './grid-selection'
import { shortPartName } from './part-palette'

export type PaletteDragState = { partId: string; x: number; y: number }

export type PaletteDropState = PaletteDragState & { id: number }

// Track the pointer even before selection, without rendering the grid on every pixel.
function PartCursor({ part, barrels }: { part?: HLGPartDefinition; barrels?: number }) {
  const cursor = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = cursor.current!
    const hide = () => { node.hidden = true }
    const follow = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return hide()
      const x = event.clientX + (event.clientX + 76 > window.innerWidth ? -72 : 14)
      const y = event.clientY + (event.clientY + 60 > window.innerHeight ? -56 : 12)
      node.style.transform = `translate3d(${x}px, ${y}px, 0)`
      node.hidden = false
    }
    hide()
    window.addEventListener('pointermove', follow, true)
    window.addEventListener('pointerdown', follow, true)
    document.documentElement.addEventListener('pointerleave', hide)
    window.addEventListener('blur', hide)
    return () => {
      window.removeEventListener('pointermove', follow, true)
      window.removeEventListener('pointerdown', follow, true)
      document.documentElement.removeEventListener('pointerleave', hide)
      window.removeEventListener('blur', hide)
    }
  }, [])
  return createPortal(<div ref={cursor} className="sd-part-cursor" aria-hidden="true">
    {part && <PartSymbol part={barrels ? { ...part, barrels } : part} />}
  </div>, document.body)
}

export function HLGGrid({
  ctrlCopyMode,
  setCtrlCopyMode,
  onStartCopy,
  sideLayer,
  vacantCells,
  blocked,
  legalCells,
  validCells,
  hull,
  design,
  drawingDesign,
  hoverCell,
  refitPlan,
  layer,
  machinery,
  mirrorPlacement,
  copyRotation,
  placementHeight,
  selectedPart,
  paletteDrag,
  paletteDrop,
  selectedWeaponSlot,
  selectedComponentId,
  mateId,
  onCellClick,
  onPartDrop,
  onSelectComponent,
  onMoveComponent,
  onCopyComponent,
  onDeleteComponent,
  onPaletteDropHandled,
  onMovePreview,
}: {
  hull: ReturnType<typeof getHullsByClass>[number]
  sideLayer: SVGGElement | null
  ctrlCopyMode: boolean
  setCtrlCopyMode: (active: boolean) => void
  onStartCopy: (component: HLGComponentInstance) => void
  design: HLGDesign
  drawingDesign: HLGDesign
  hoverCell?: HLGCell
  blocked: ReturnType<typeof gunObstructions>
  refitPlan: string
  layer: 'deck' | 'internal'
  machinery: boolean
  mirrorPlacement: boolean
  copyRotation?: HLGRotation
  placementHeight: number
  legalCells: Set<number>
  vacantCells?: ReadonlySet<number>
  validCells: Set<number>
  selectedPart?: HLGPartDefinition
  paletteDrag: PaletteDragState | null
  paletteDrop: PaletteDropState | null
  selectedWeaponSlot: number | null
  selectedComponentId: string | null
  mateId?: string
  onCellClick: (cell: HLGCell) => void
  onPartDrop: (partId: string, cell: HLGCell) => boolean
  onSelectComponent: (id: string) => void
  onMoveComponent: (id: string, cell: HLGCell) => boolean
  onCopyComponent: (id: string, cell: HLGCell) => boolean
  onDeleteComponent: (id: string) => void
  onPaletteDropHandled: () => void
  onMovePreview: (preview: ComponentMovePreview | null) => void
}) {
  const spec = useMemo(() => hlgGridSpec(hull), [hull])
  const gridRef = useRef<HTMLDivElement | null>(null)
  type DragState = { startX: number; startY: number; id: string; cell: HLGCell; moved: boolean; copying: boolean; deleteCandidate: boolean; blocked: boolean }
  const dragRef = useRef<DragState | null>(null)
  const suppressCopyClick = useRef(false)
  const [drag, setDrag] = useState<DragState | null>(null)
  const [pointerTile, setPointerTile] = useState<HLGCell | null>(null)
  const mounted = design.components.find(item => item.instanceId === selectedComponentId)
  const activePart = selectedPart ?? (mounted && HLG_PART_BY_ID[mounted.partId])
  const orientation = selectedPart ? copyRotation : mounted?.rotation
  const targets = useMemo(() => {
    if (!activePart || !legalCells.size) return new Map<number, HLGCell>()
    // Fore/aft orientation differs by 180 degrees, so the footprint is constant.
    const rotation = placementRotation(spec, activePart, { r: 0, c: spec.centerC }, orientation)
    const map = placementTargets(legalCells, spec.cols, rotateFootprint(activePart.footprint, rotation))
    // Let small mounts catch a neighbouring symmetric track without crossing
    // the centreline or accepting a tile that failed the placement checks.
    if (validCells !== legalCells) {
      const extra = new Map<number, HLGCell>()
      for (const index of validCells) {
        if (map.has(index)) continue
        const side = Math.sign(index % spec.cols - spec.centerC)
        const adjacent = map.get(index - side) ?? map.get(index + side)
        if (adjacent && adjacent.r === Math.floor(index / spec.cols) &&
          Math.sign(adjacent.c - spec.centerC) === side) extra.set(index, adjacent)
      }
      for (const [index, cell] of extra) map.set(index, cell)
    }
    if (machinery && vacantCells) {
      for (const index of map.keys()) if (!vacantCells.has(index)) map.delete(index)
    }
    return map
  }, [activePart, legalCells, validCells, spec, orientation, machinery, vacantCells])
  const snap = useCallback((cell: HLGCell) => targets.get(cell.r * spec.cols + cell.c) ?? cell, [targets, spec.cols])
  const inWorkArea = (cell: HLGCell) => !machinery || vacantCells?.has(cell.r * spec.cols + cell.c)
  const placementPreviewCell = pointerTile && inWorkArea(pointerTile) ? snap(pointerTile) : null
  const handledPaletteDropRef = useRef<number | null>(null)

  const setDragState = (next: typeof drag) => {
    dragRef.current = next
    setDrag(next)
    // Reserve the originals from pointer-down, including when a copy crosses an invalid cell.
    onMovePreview(next && (next.copying || (next.moved && !next.blocked)) ? {
      instanceId: next.id, cell: next.cell, copying: next.copying,
      hidden: !next.moved || next.blocked || next.deleteCandidate,
    } : null)
  }

  useEffect(() => {
    const handleBlur = () => { setCtrlCopyMode(false); setDragState(null) }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDragState(null)
      if (event.key === 'Control') {
        setCtrlCopyMode(true)
        if (dragRef.current) setDragState({ ...dragRef.current, copying: true })
        else if (hoverCell) onMovePreview(null)
      }
    }
    const handleKeyUp = (event: KeyboardEvent) => {
      // The active drag keeps its own copy flag until pointer-up.
      if (event.key === 'Control') setCtrlCopyMode(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', handleBlur)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', handleBlur)
    }
  }, [design, hull, onMovePreview, hoverCell, setCtrlCopyMode])

  const cellFromClient = (clientX: number, clientY: number): { cell: HLGCell; outOfBounds: boolean } | null => {
    const grid = gridRef.current
    if (!grid) return null
    const rect = grid.getBoundingClientRect()
    const r = spec.rows - 1 - Math.floor(((clientX - rect.left) / rect.width) * spec.rows)
    const c = Math.floor(((clientY - rect.top) / rect.height) * spec.cols)
    if (!Number.isFinite(c) || !Number.isFinite(r)) return null
    const outOfBounds = c < 0 || c >= spec.cols || r < 0 || r >= spec.rows
    return {
      cell: {
        c: clamp(c, 0, spec.cols - 1),
        r: clamp(r, 0, spec.rows - 1),
      },
      outOfBounds,
    }
  }

  const cellFromPointer = (event: ReactPointerEvent): { cell: HLGCell; outOfBounds: boolean } | null => cellFromClient(event.clientX, event.clientY)

  useEffect(() => {
    if (!paletteDrag || !selectedPart) return
    const pointerCell = cellFromClient(paletteDrag.x, paletteDrag.y)
    if (!pointerCell || pointerCell.outOfBounds || !hlgCellIsInsideHull(hull, pointerCell.cell)) {
      setPointerTile(null)
      return
    }
    setPointerTile(pointerCell.cell)
  }, [paletteDrag?.x, paletteDrag?.y, paletteDrag?.partId, selectedPart?.partId, hull, spec.cols, spec.rows])

  useEffect(() => {
    if (!paletteDrop || handledPaletteDropRef.current === paletteDrop.id) return
    handledPaletteDropRef.current = paletteDrop.id
    const pointerCell = cellFromClient(paletteDrop.x, paletteDrop.y)
    if (pointerCell && !pointerCell.outOfBounds && hlgCellIsInsideHull(hull, pointerCell.cell)) {
      onPartDrop(paletteDrop.partId, snap(pointerCell.cell))
    }
    setPointerTile(null)
    onPaletteDropHandled()
  }, [paletteDrop, hull, onPartDrop, onPaletteDropHandled, spec.cols, spec.rows, snap])

  const dragValid = drag && !drag.blocked && (!drag.moved || legalCells.has(drag.cell.r * spec.cols + drag.cell.c))

  const beginDrag = (event: ReactPointerEvent<HTMLButtonElement>, component: HLGComponentInstance) => {
    if (copyRotation !== undefined && !mounted && !event.ctrlKey && !ctrlCopyMode) return
    const pointerCell = cellFromPointer(event)
    if (!pointerCell) return
    suppressCopyClick.current = false
    event.currentTarget.setPointerCapture(event.pointerId)
    event.preventDefault()
    event.stopPropagation()
    onSelectComponent(component.instanceId)
    setDragState({
      id: component.instanceId,
      startX: event.clientX, startY: event.clientY,
      cell: component.cell,
      moved: false,
      copying: event.ctrlKey || ctrlCopyMode,
      deleteCandidate: false, blocked: false,
    })
  }

  // The pointer targets the highlighted centre, even when grabbing a part by its edge.
  const dragAtPointer = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = dragRef.current
    if (!current || (!current.moved && Math.hypot(event.clientX - current.startX, event.clientY - current.startY) < 5)) return current
    const target = cellFromPointer(event)
    if (!target) return null
    const cell = snap(target.cell)
    const outside = target.outOfBounds || !hlgCellIsInsideHull(hull, target.cell)
    return {
      ...current,
      cell,
      moved: true,
      copying: current.copying || event.ctrlKey || ctrlCopyMode,
      deleteCandidate: !machinery && outside,
      blocked: machinery && (outside || !inWorkArea(target.cell) || !legalCells.has(cell.r * spec.cols + cell.c)),
    }
  }

  const updateDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const next = dragAtPointer(event)
    if (next !== dragRef.current) setDragState(next)
  }

  const finishDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = dragAtPointer(event)
    if (!current) return setDragState(null)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    event.preventDefault()
    event.stopPropagation()
    if (current.copying && !current.moved && mounted) {
      suppressCopyClick.current = true
      onStartCopy(mounted)
    } else if (current.deleteCandidate && current.moved && !current.copying) {
      onDeleteComponent(current.id)
    } else if (!current.deleteCandidate && !current.blocked && current.moved) {
      // Captured pointers also click the source after drop. Keep the copy tool active.
      if (current.copying) suppressCopyClick.current = onCopyComponent(current.id, current.cell)
      else onMoveComponent(current.id, current.cell)
    }
    setDragState(null)
  }

  const dropPartOnCell = (event: ReactDragEvent<HTMLElement>, cell: HLGCell) => {
    const partId = event.dataTransfer.getData('application/x-battleship-part') || event.dataTransfer.getData('text/plain')
    if (!partId) return
    event.preventDefault()
    event.stopPropagation()
    setPointerTile(null)
    onPartDrop(partId, snap(cell))
  }

  const dragPartOverCell = (event: ReactDragEvent<HTMLElement>, cell: HLGCell) => {
    if (!hlgCellIsInsideHull(hull, cell)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    setPointerTile(cell)
  }

  const dragPartOverPointer = (event: ReactDragEvent<HTMLElement>) => {
    const pointerCell = cellFromClient(event.clientX, event.clientY)
    if (!pointerCell) return
    dragPartOverCell(event, pointerCell.cell)
  }

  const dragPartOverPointerCapture = (event: ReactDragEvent<HTMLElement>) => {
    if (!isPalettePartDrag(event)) return
    dragPartOverPointer(event)
    event.stopPropagation()
  }

  const dropPartAtPointer = (event: ReactDragEvent<HTMLElement>) => {
    const pointerCell = cellFromClient(event.clientX, event.clientY)
    if (!pointerCell) return
    dropPartOnCell(event, pointerCell.cell)
  }

  const dropPartAtPointerCapture = (event: ReactDragEvent<HTMLElement>) => {
    if (!isPalettePartDrag(event)) return
    dropPartAtPointer(event)
  }

  const updatePlacementPreviewFromPointer = (event: ReactPointerEvent<HTMLElement>) => {
    if (dragRef.current || paletteDrag) return
    if (!selectedPart) {
      if (!mounted || event.buttons || event.pointerType === 'touch') return
      const tile = (event.target as Element).closest('.sd-hlg-cell')
      const pointer = cellFromClient(event.clientX, event.clientY)
      setPointerTile(pointer && !pointer.outOfBounds ? pointer.cell : null)
      const cell = tile && pointer && !pointer.outOfBounds && hlgCellIsInsideHull(hull, pointer.cell)
        ? targets.get(pointer.cell.r * spec.cols + pointer.cell.c) : undefined
      if (cell && (cell.r !== mounted.cell.r || cell.c !== mounted.cell.c)) {
        if (cell.r !== hoverCell?.r || cell.c !== hoverCell.c) onMovePreview({ instanceId: mounted.instanceId, cell, hovering: true })
      } else if (hoverCell) onMovePreview(null)
      return
    }
    const pointerCell = cellFromClient(event.clientX, event.clientY)
    if (!pointerCell || pointerCell.outOfBounds || !hlgCellIsInsideHull(hull, pointerCell.cell)) {
      setPointerTile(null)
      return
    }
    setPointerTile(pointerCell.cell)
  }

  const placeSelectedPartAtPointer = (event: ReactPointerEvent<HTMLElement> | ReactMouseEvent<HTMLElement>): boolean => {
    if (!selectedPart) return false
    const pointerCell = cellFromClient(event.clientX, event.clientY)
    if (!pointerCell || pointerCell.outOfBounds || !hlgCellIsInsideHull(hull, pointerCell.cell)) return false
    if (componentAtCell(design, pointerCell.cell, selectedPart)) return false
    onCellClick(snap(pointerCell.cell))
    return true
  }

  const frame = drawingFrame(hull)
  const overlayDesign = drawingDesign
  const showPlacement = selectedPart && placementPreviewCell && !componentAtCell(design, placementPreviewCell, selectedPart)
  const previewComponent: HLGComponentInstance | undefined = showPlacement ? {
    instanceId: 'placement-preview',
    mountHeight: placementHeight,
    partId: selectedPart.partId,
    category: selectedPart.category,
    cell: placementPreviewCell,
    rotation: placementRotation(spec, selectedPart, placementPreviewCell, copyRotation),
    barrels: slotBarrels(design, selectedPart, selectedWeaponSlot ?? undefined),
    weaponSlot: selectedPart.type ? selectedWeaponSlot ?? undefined : undefined,
  } : undefined
  const placementValid = !!placementPreviewCell && legalCells.has(placementPreviewCell.r * spec.cols + placementPreviewCell.c)
  const moving = mounted && !selectedPart && (hoverCell || (drag?.moved && !drag.blocked && !drag.deleteCandidate))
    ? drawingDesign.components.find(item => item.instanceId === (drag?.copying ? COPY_PREVIEW_ID : mounted.instanceId))
    : undefined
  const moveValid = dragValid ?? true
  const copyMate = moving && drag?.copying && moveValid && mirrorPlacement && !isSharedDeckPart(moving.category)
    ? placementMate(hull, design, moving) : undefined
  const movingMate = moving && !drag?.copying
    ? drawingDesign.components.find(item => item.instanceId === (mateId ?? MIRROR_PREVIEW_ID))
    : copyMate?.valid ? copyMate.component : undefined
  const sideCell = drag?.moved ? drag.cell : pointerTile
  const sidePreview = previewComponent ?? moving ?? (sideCell && activePart && activePart.category !== 'aux' ? {
    instanceId: 'invalid-side-preview', partId: activePart.partId, category: activePart.category,
    cell: sideCell, rotation: placementRotation(spec, activePart, sideCell, orientation),
    mountHeight: mounted?.mountHeight ?? placementHeight,
    barrels: mounted?.barrels ?? slotBarrels(design, activePart, selectedWeaponSlot ?? undefined),
  } : null)
  const ghost = (item: HLGComponentInstance, legal: boolean) => {
    const { x, y } = frame.origin(item)
    const lines = partDrawing(frame, item, HLG_PART_BY_ID[item.partId]!)
    return <svg className="sd-hull-plan-outline sd-ghost-outline" data-valid={legal}
      viewBox={`${frame.left} ${-frame.height / 2} ${frame.width} ${frame.height}`} aria-hidden="true">
      <path d={lines.plan + (lines.battery?.plan ?? '')} transform={`translate(${x} ${y})`}
        fill="none" stroke="currentColor" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
    </svg>
  }
  const cells = []
  for (let r = 0; r < spec.rows; r++) {
    for (let c = 0; c < spec.cols; c++) {
      const cell = { c, r }
      const inside = hlgCellIsInsideHull(hull, cell)
      const zones = hlgCellZones(hull, cell)
      const candidate = legalCells.has(r * spec.cols + c)
      const vacant = vacantCells?.has(r * spec.cols + c)
      const covered = targets.has(r * spec.cols + c)
      const cellAction = selectedPart ? '配置' : '移動'
      const edgeClass = inside ? [
        !hlgCellIsInsideHull(hull, { c, r: r - 1 }) ? ' sd-hlg-cell--edge-fore' : '',
        !hlgCellIsInsideHull(hull, { c, r: r + 1 }) ? ' sd-hlg-cell--edge-aft' : '',
        !hlgCellIsInsideHull(hull, { c: c - 1, r }) ? ' sd-hlg-cell--edge-port' : '',
        !hlgCellIsInsideHull(hull, { c: c + 1, r }) ? ' sd-hlg-cell--edge-starboard' : '',
      ].join('') : ''
      cells.push(
        <button
          key={`${c},${r}`}
          data-vacant={vacant || undefined}
          data-move-target={hoverCell?.r === r && hoverCell.c === c || undefined}
          className={`sd-hlg-cell${inside ? ' sd-hlg-cell--inside' : ''}${zones.includes('side') ? ' sd-hlg-cell--side' : ''}${candidate ? selectedPart ? ' sd-hlg-cell--valid' : ' sd-hlg-cell--movable' : covered ? ' sd-hlg-cell--snap' : ''}${edgeClass}`}
          style={{ gridColumn: spec.rows - r, gridRow: c + 1 }}
          onMouseEnter={() => setPointerTile(cell)}
          onFocus={() => setPointerTile(cell)}
          onClick={() => {
            setPointerTile(cell)
            onCellClick(snap(cell))
          }}
          onDragOver={(event) => {
            if (inside) {
              event.preventDefault()
              event.dataTransfer.dropEffect = 'copy'
              setPointerTile(cell)
            }
          }}
          onDrop={(event) => dropPartOnCell(event, cell)}
          type="button"
          aria-label={`${c},${r}`}
          aria-description={covered ? `${cellAction}できます` : vacant ? '空きマス' : undefined}
        />,
      )
    }
  }

  return (
    <div className="sd-hlg-grid-wrap" style={{ width: `min(100cqw, ${100000 / (frame.beam + 70)}cqh)`, aspectRatio: `1000 / ${frame.beam + 70}` }}>
      <div
        ref={gridRef}
        className="sd-hlg-grid"
        style={{
          gridTemplateColumns: `repeat(${spec.rows}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${spec.cols}, minmax(0, 1fr))`,
          position: 'absolute', width: `${frame.width / 10}%`, left: `${frame.left / 10}%`,
          top: '50%', transform: 'translateY(-50%)', aspectRatio: `${frame.width} / ${frame.height}`,
        }}
        onMouseLeave={() => {
          setPointerTile(null)
          if (hoverCell) onMovePreview(null)
        }}
        onDragOverCapture={dragPartOverPointerCapture}
        onDropCapture={dropPartAtPointerCapture}
        onDragOver={dragPartOverPointer}
        onDrop={dropPartAtPointer}
        onPointerMove={updatePlacementPreviewFromPointer}
      >
        <PartCursor part={moving || showPlacement || (drag && !drag.moved) ? undefined : activePart}
          barrels={selectedPart ? slotBarrels(design, selectedPart, selectedWeaponSlot ?? undefined) : mounted?.barrels} />
        {sideLayer && sidePreview && createPortal(
          <SideGhost frame={frame} component={sidePreview} valid={previewComponent ? placementValid : !!moving && moveValid} />, sideLayer)}
        <HullPlanOutline hull={hull} design={overlayDesign} refitPlan={refitPlan} selectedId={selectedComponentId} showMachinery={layer === 'deck'} />
        {cells}
        {layer === 'deck' && <GunBarrelOverlay hull={hull} design={overlayDesign} selectedId={selectedComponentId}
          preview={previewComponent ?? moving} previewValid={previewComponent ? placementValid : moveValid} />}
        <div
          className="sd-hlg-centerline"
          style={{ gridColumn: `1 / span ${spec.rows}`, gridRow: `${spec.centerC + 1}` }}
        />
        {movingMate && layer === 'deck' && ghost(movingMate, moveValid)}
        {moving && layer === 'deck' && ghost(moving, moveValid)}
        {moving && activePart && [drag?.copying ? undefined : moving, movingMate].map(item => {
          if (!item) return null
          const rect = componentRect(item, activePart)
          const footprint = rotateFootprint(activePart.footprint, item.rotation)
          return <div key={item.instanceId} aria-hidden="true" className={`sd-hlg-placement-ghost sd-move-ghost sd-hlg-placement-ghost--${moveValid ? 'valid' : 'invalid'}`}
            style={{
              gridColumn: `${spec.rows - Math.floor(rect.top) - Math.ceil(footprint.h) + 1} / span ${Math.ceil(footprint.h)}`,
              gridRow: `${Math.floor(rect.left) + 1} / span ${Math.ceil(footprint.w)}`,
            }}>
            {layer === 'internal' && <PartPlanDrawing part={activePart} rotation={item.rotation} />}
          </div>
        })}
        {previewComponent && selectedPart && placementPreviewCell && (() => {
          const rotation = previewComponent.rotation
          const footprint = rotateFootprint(selectedPart.footprint, rotation)
          const rect = componentRect(previewComponent, selectedPart)
          const valid = placementValid
          const mate = valid && mirrorPlacement && !isSharedDeckPart(selectedPart.category)
            ? placementMate(hull, design, previewComponent) : undefined
          const mirrorPreview = mate && (mate.valid || !machinery)
            ? { ...mate, rect: componentRect(mate.component, selectedPart) } : null
          return (
            <>
              {layer === 'deck' && ghost(previewComponent, valid)}
              {layer === 'deck' && mirrorPreview && ghost(mirrorPreview.component, mirrorPreview.valid)}
              <div
                className={`sd-hlg-placement-ghost sd-hlg-component--${selectedPart.category}${valid ? ' sd-hlg-placement-ghost--valid' : ' sd-hlg-placement-ghost--invalid'}`}
                style={{
                  gridColumn: `${spec.rows - Math.floor(rect.top) - Math.ceil(footprint.h) + 1} / span ${Math.ceil(footprint.h)}`,
                  gridRow: `${Math.floor(rect.left) + 1} / span ${Math.ceil(footprint.w)}`,
                }}
              >
                {layer === 'internal' && <PartPlanDrawing part={selectedPart} rotation={rotation} />}<span className="sd-plan-part-label">{shortPartName(selectedPart)}</span>
              </div>
              {mirrorPreview && (
                <div
                  className={`sd-hlg-placement-ghost sd-hlg-placement-ghost--mirror sd-hlg-component--${selectedPart.category}${mirrorPreview.valid ? ' sd-hlg-placement-ghost--valid' : ' sd-hlg-placement-ghost--invalid'}`}
                  style={{
                    gridColumn: `${spec.rows - Math.floor(mirrorPreview.rect.top) - Math.ceil(footprint.h) + 1} / span ${Math.ceil(footprint.h)}`,
                    gridRow: `${Math.floor(mirrorPreview.rect.left) + 1} / span ${Math.ceil(footprint.w)}`,
                  }}
                >
                  {layer === 'internal' && <PartPlanDrawing part={selectedPart} rotation={mirrorPreview.component.rotation} />}<span className="sd-plan-part-label">対称</span>
                </div>
              )}
            </>
          )
        })()}
        {design.components.map(component => {
          const part = HLG_PART_BY_ID[component.partId]
          if (!part || part.category === 'aux' || !inDesignArea(part.category, machinery) || designerLayerForPart(part) !== layer) return null
          // Leave hit areas at their saved positions so the preview cannot intercept the destination click.
          const selected = selectedComponentId === component.instanceId || mateId === component.instanceId
          if (component.instanceId === mateId && moving && !movingMate) return null
          const displayedComponent = hoverCell ? component : drawingDesign.components.find(item => item.instanceId === component.instanceId) ?? component
          const footprint = rotateFootprint(part.footprint, displayedComponent.rotation)
          const rect = componentRect(displayedComponent, part)
          return (
            <button
              key={component.instanceId}
              className={`sd-hlg-component sd-hlg-component--${component.category}${selected ? ' sd-hlg-component--selected' : ''}${drag?.id === component.instanceId ? ' sd-hlg-component--dragging' : ''}${drag?.id === component.instanceId && drag.copying ? ' sd-hlg-component--copying' : ''}${drag?.id === component.instanceId && drag.deleteCandidate ? ' sd-hlg-component--delete' : ''}${drag?.id === component.instanceId && !dragValid && !drag.deleteCandidate ? ' sd-hlg-component--invalid' : ''}`}
              style={{
                gridColumn: `${spec.rows - Math.floor(rect.top) - Math.ceil(footprint.h) + 1} / span ${Math.ceil(footprint.h)}`,
                gridRow: `${Math.floor(rect.left) + 1} / span ${Math.ceil(footprint.w)}`,
              }}
              onPointerDown={(event) => beginDrag(event, component)}
              onPointerMove={updateDrag}
              onPointerUp={finishDrag}
              onPointerCancel={() => setDragState(null)}
              onLostPointerCapture={() => setDragState(null)}
              onClick={(event) => {
                event.stopPropagation()
                if (event.detail && suppressCopyClick.current) {
                  suppressCopyClick.current = false
                  return
                }
                if (placeSelectedPartAtPointer(event) || copyRotation !== undefined) return
                onSelectComponent(component.instanceId)
              }}
              type="button"
              aria-pressed={selected}
              data-blocked={blocked.has(component.instanceId) || undefined}
              aria-label={`${part.name}、砲台高${normalizedMountHeight(component.mountHeight)}m、${component.rotation}度${blocked.has(component.instanceId) ? '、' + blocked.get(component.instanceId)!.blockers.map(b => b.direction).join('・') + '射線が遮られています' : ''}`}
              title={`${part.name} / ${component.rotation}°${isGunMount(part.type) ? ` / 砲台高 ${normalizedMountHeight(component.mountHeight)}m` : ''}`}
            >
              {layer === 'internal' && <PartPlanDrawing part={part} rotation={component.rotation} barrels={component.barrels} />}<span className="sd-plan-part-label">{shortPartName(part)}</span>
            </button>
          )
        })}
        {drag?.copying && drag.moved && !drag.blocked && (() => {
          const source = design.components.find(component => component.instanceId === drag.id)
          const part = source ? HLG_PART_BY_ID[source.partId] : undefined
          if (!source || !part) return null
          const rotation = placementRotation(spec, part, drag.cell, source.rotation)
          const footprint = rotateFootprint(part.footprint, rotation)
          const rect = componentRect({ ...source, cell: drag.cell, rotation }, part)
          return (
            <div
              className={`sd-hlg-copy-ghost sd-hlg-component--${source.category}${drag.deleteCandidate ? ' sd-hlg-copy-ghost--delete' : ''}${!dragValid && !drag.deleteCandidate ? ' sd-hlg-copy-ghost--invalid' : ''}`}
              style={{
                gridColumn: `${spec.rows - Math.floor(rect.top) - Math.ceil(footprint.h) + 1} / span ${Math.ceil(footprint.h)}`,
                gridRow: `${Math.floor(rect.left) + 1} / span ${Math.ceil(footprint.w)}`,
              }}
            >
              {layer === 'internal' && <PartPlanDrawing part={part} rotation={source.rotation} barrels={source.barrels} />}<span className="sd-plan-part-label">コピー</span>
            </div>
          )
        })()}
        {selectedComponentId && (() => {
          const component = drawingDesign.components.find(item => item.instanceId === selectedComponentId)
          const part = component ? HLG_PART_BY_ID[component.partId] : undefined
          return component && part?.type
            ? <FiringArcOverlay component={component} part={part} frame={frame} blockers={blocked.get(component.instanceId)?.blockers.map(b => b.target.component)} />
            : null
        })()}
        {(ctrlCopyMode || drag?.copying) && <div className="sd-hlg-copy-mode">コピー中</div>}
      </div>
    </div>
  )
}

function isPalettePartDrag(event: ReactDragEvent<HTMLElement>): boolean {
  return Array.from(event.dataTransfer.types).some(type => type === 'application/x-battleship-part' || type === 'text/plain')
}
