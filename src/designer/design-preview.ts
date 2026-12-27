import { HLG_PART_BY_ID, placementRotation, type HLGGridSpec, type HLGFootprint, type HLGCell, type HLGDesign } from './hlg-system'

// SVG paints later siblings on top. Never reorder the saved layout.
export function drawingOrder(design: HLGDesign, selectedId: string | null) {
  const items = design.components
  const index = selectedId ? items.findIndex(item => item.instanceId === selectedId) : -1
  if (index < 0 || index === items.length - 1) return items
  return [...items.slice(0, index), ...items.slice(index + 1), items[index]!]
}

export interface ComponentMovePreview { instanceId: string; cell: HLGCell; copying?: boolean; hovering?: boolean; hidden?: boolean }
export const COPY_PREVIEW_ID = 'design-copy-preview'

/** A shared drawing snapshot only; never writes to saved design or undo history. */
export function previewDesignMove(design: HLGDesign, preview: ComponentMovePreview | null, spec: HLGGridSpec): HLGDesign {
  if (!preview || preview.hidden) return design
  const source = design.components.find(component => component.instanceId === preview.instanceId)
  if (!source) return design
  const part = HLG_PART_BY_ID[source.partId]
  if (!part) return design
  const moved = { ...source, cell: { ...preview.cell }, rotation: placementRotation(spec, part, preview.cell, source.rotation) }
  return { ...design, components: preview.copying
    ? [...design.components, { ...moved, factoryGallery: undefined, instanceId: COPY_PREVIEW_ID }]
    : design.components.map(component => component.instanceId === source.instanceId ? moved : component) }
}

/** Preserve lateral position and height when dragging the longitudinal side view. */
export function sideDragCell(origin: HLGCell, deltaPixels: number, svgWidth: number, svgHeight: number, rows: number, pitch = 1000 / rows, drawingHeight = 175, drawingWidth = 1000): HLGCell {
  const scale = Math.min(svgWidth / drawingWidth, svgHeight / drawingHeight)
  if (scale <= 0 || !Number.isFinite(scale)) return { ...origin }
  return { c: origin.c, r: Math.max(0, Math.min(rows - 1, origin.r - Math.round(deltaPixels / scale / pitch))) }
}

/** Each green tile targets the nearest legal centre whose footprint covers it. */
export function placementTargets(centres: ReadonlySet<number>, cols: number, footprint: HLGFootprint) {
  const targets = new Map<number, HLGCell>()
  const halfW = Math.floor(footprint.w / 2)
  const halfH = Math.floor(footprint.h / 2)
  for (const index of centres) {
    const centre = { c: index % cols, r: Math.floor(index / cols) }
    for (let dr = -halfH; dr <= halfH; dr++) {
      for (let dc = -halfW; dc <= halfW; dc++) {
        const key = index + dr * cols + dc
        const previous = targets.get(key)
        if (previous && (previous.r - centre.r - dr) ** 2 + (previous.c - centre.c - dc) ** 2 <= dr ** 2 + dc ** 2) continue
        targets.set(key, centre)
      }
    }
  }
  return targets
}
