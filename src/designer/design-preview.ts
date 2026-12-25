import { HLG_PART_BY_ID, placementRotation, type HLGGridSpec, type HLGCell, type HLGDesign } from './hlg-system'

export interface ComponentMovePreview { instanceId: string; cell: HLGCell; copying?: boolean }
export const COPY_PREVIEW_ID = 'design-copy-preview'

/** A shared drawing snapshot only; never writes to saved design or undo history. */
export function previewDesignMove(design: HLGDesign, preview: ComponentMovePreview | null, spec: HLGGridSpec): HLGDesign {
  if (!preview) return design
  const source = design.components.find(component => component.instanceId === preview.instanceId)
  if (!source) return design
  const part = HLG_PART_BY_ID[source.partId]
  if (!part) return design
  const moved = { ...source, cell: { ...preview.cell }, rotation: placementRotation(spec, part, preview.cell, source.rotation) }
  return { ...design, components: preview.copying
    ? [...design.components, { ...moved, instanceId: COPY_PREVIEW_ID }]
    : design.components.map(component => component.instanceId === source.instanceId ? moved : component) }
}

/** Preserve lateral position and height when dragging the longitudinal side view. */
export function sideDragCell(origin: HLGCell, deltaPixels: number, svgWidth: number, svgHeight: number, rows: number, pitch = 1000 / rows, drawingHeight = 175): HLGCell {
  const scale = Math.min(svgWidth / 1000, svgHeight / drawingHeight)
  if (scale <= 0 || !Number.isFinite(scale)) return { ...origin }
  return { c: origin.c, r: Math.max(0, Math.min(rows - 1, origin.r - Math.round(deltaPixels / scale / pitch))) }
}
