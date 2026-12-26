import { HLG_PART_BY_ID, placementRotation, type HLGGridSpec, type HLGFootprint, type HLGCell, type HLGDesign } from './hlg-system'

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
    ? [...design.components, { ...moved, instanceId: COPY_PREVIEW_ID }]
    : design.components.map(component => component.instanceId === source.instanceId ? moved : component) }
}

/** Preserve lateral position and height when dragging the longitudinal side view. */
export function sideDragCell(origin: HLGCell, deltaPixels: number, svgWidth: number, svgHeight: number, rows: number, pitch = 1000 / rows, drawingHeight = 175): HLGCell {
  const scale = Math.min(svgWidth / 1000, svgHeight / drawingHeight)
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

/** Prefer an installed mate, then the innermost non-overlapping symmetric pair.
 * Keep a deliberate centreline target for weapons and retain isolated legal gaps. */
export function symmetricCentres(legal: Set<number>, spec: HLGGridSpec, footprint: HLGFootprint,
  installed: HLGCell[], keepCentre: boolean): Set<number> {
  const { cols, centerC } = spec
  const mates = new Set(installed.filter(cell => cell.c !== centerC)
    .map(cell => cell.r * cols + 2 * centerC - cell.c).filter(index => legal.has(index)))
  // A click anywhere over a matching footprint should line up with the existing
  // part, including clicks a few rows before or after its exact centre.
  const nearMate = new Set<number>()
  for (const index of mates) {
    const row = Math.floor(index / cols)
    for (let delta = 1 - footprint.h; delta < footprint.h; delta++) nearMate.add(row + delta)
  }
  const result = new Set(mates)
  const rows = new Map<number, number[]>()
  for (const index of legal) {
    const row = Math.floor(index / cols)
    if (nearMate.has(row)) continue
    const candidates = rows.get(row)
    if (candidates) candidates.push(index)
    else rows.set(row, [index])
  }
  for (const [row, candidates] of rows) {
    const centre = row * cols + centerC
    let offset = Math.ceil(footprint.w / 2)
    while (offset <= centerC && !(legal.has(centre - offset) && legal.has(centre + offset))) offset++
    if (offset > centerC) {
      for (const index of candidates) result.add(index)
    } else {
      result.add(centre - offset)
      if (keepCentre && legal.has(centre)) result.add(centre)
      result.add(centre + offset)
    }
  }
  return result
}
