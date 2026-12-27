import { useLayoutEffect, useRef, type RefObject } from 'react'
import type { HLGCell, HLGGridSpec } from './hlg-types'

const VACANT = 1
const COVERED = 2
const CENTRE = 4
const PLACING = 8

function paintCell(ctx: CanvasRenderingContext2D, spec: HLGGridSpec, index: number, flags: number) {
  // The bow points right. Round shared boundaries, not individual cell sizes.
  const x = spec.rows - 1 - Math.floor(index / spec.cols)
  const y = index % spec.cols
  const dx = ctx.canvas.width / spec.rows
  const dy = ctx.canvas.height / spec.cols
  const left = Math.round(x * dx)
  const top = Math.round(y * dy)
  const width = Math.round((x + 1) * dx) - left
  const height = Math.round((y + 1) * dy) - top
  ctx.clearRect(left, top, width, height)
  if (flags & CENTRE) {
    ctx.fillStyle = '#51efa1'
    ctx.fillRect(left, top, width, height)
    // Leave a bright centre even when the whole ship fits into a narrow viewport.
    const line = Math.min(Math.round(devicePixelRatio), Math.floor(Math.min(width, height) / 3))
    if (line > 0) {
      ctx.fillStyle = '#073b4759'
      ctx.fillRect(left, top, width, line)
      ctx.fillRect(left, top + line, line, height - line)
    }
  } else if (flags & VACANT) {
    ctx.fillStyle = '#29ce8180'
    ctx.fillRect(left, top, width, height)
  }
}

// Buttons retain their keyboard and screen-reader behaviour. The canvas only paints hints.
export function usePlacementMap(grid: RefObject<HTMLDivElement | null>, spec: HLGGridSpec,
  legal: ReadonlySet<number>, targets: ReadonlyMap<number, HLGCell>, vacant: ReadonlySet<number> | undefined,
  placing: boolean, hover?: HLGCell) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const tiles = useRef<NodeListOf<HTMLButtonElement> | null>(null)
  const hints = useRef<Uint8Array | null>(null)

  useLayoutEffect(() => {
    const previousTiles = tiles.current
    tiles.current = grid.current!.querySelectorAll<HTMLButtonElement>('.sd-hlg-cell')
    if (previousTiles?.[0] !== tiles.current[0]) hints.current = null
    const layer = canvas.current!
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      const size = entry.devicePixelContentBoxSize?.[0]
      layer.width = size?.inlineSize ?? Math.round(entry.contentRect.width * devicePixelRatio)
      layer.height = size?.blockSize ?? Math.round(entry.contentRect.height * devicePixelRatio)
      const ctx = layer.getContext('2d')!
      hints.current?.forEach((flags, index) => {
        if (flags & (CENTRE | VACANT)) paintCell(ctx, spec, index, flags)
      })
    })
    observer.observe(layer, { box: 'device-pixel-content-box' })
    return () => observer.disconnect()
  }, [grid, spec])

  useLayoutEffect(() => {
    const previous = hints.current
    // One byte per grid button, in the same row-major order as HullCells.
    const next = new Uint8Array(spec.rows * spec.cols)
    if (vacant) for (const i of vacant) next[i] = VACANT
    const mode = placing ? PLACING : 0
    for (const i of targets.keys()) next[i] = next[i]! | COVERED | mode
    for (const i of legal) next[i] = next[i]! | CENTRE | mode
    const ctx = canvas.current!.getContext('2d')!
    for (let index = 0; index < next.length; index++) {
      const before = previous?.[index] ?? 0
      const after = next[index]!
      const changed = before ^ after
      if (!changed) continue
      const tile = tiles.current![index]!
      if ((before | after) & CENTRE && changed & (CENTRE | PLACING)) {
        tile.classList.toggle('sd-hlg-cell--valid', !!(after & CENTRE) && placing)
        tile.classList.toggle('sd-hlg-cell--movable', !!(after & CENTRE) && !placing)
      }
      if (changed & (COVERED | CENTRE)) tile.classList.toggle('sd-hlg-cell--snap', !!(after & COVERED) && !(after & CENTRE))
      if (changed & VACANT) {
        if (after & VACANT) tile.dataset.vacant = 'true'
        else tile.removeAttribute('data-vacant')
      }
      if (changed & (COVERED | VACANT | PLACING)) {
        if (after & COVERED) tile.setAttribute('aria-description', placing ? '配置できます' : '移動できます')
        else if (after & VACANT) tile.setAttribute('aria-description', '空きマス')
        else tile.removeAttribute('aria-description')
      }
      if (changed & (CENTRE | VACANT)) paintCell(ctx, spec, index, after)
    }
    hints.current = next
  }, [spec, legal, targets, vacant, placing])

  const hoverIndex = hover && hover.r * spec.cols + hover.c
  useLayoutEffect(() => {
    if (hoverIndex === undefined) return
    const tile = tiles.current?.[hoverIndex]
    if (!tile) return
    tile.dataset.moveTarget = 'true'
    return () => tile.removeAttribute('data-move-target')
  }, [hoverIndex, spec])
  return canvas
}
