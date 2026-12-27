import { useMemo } from 'react'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { designHullSize } from '../game/data/hull-size'
import { KNOTS_PER_UNIT } from '../game/simulation/movement'
import { hlgCellIsInsideHull, hlgGridSpec } from './hlg-grid'
import './HullStats.css'

function deckCells(hull: HullCatalogEntry) {
  const { rows, cols } = hlgGridSpec(hull)
  let count = 0
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (hlgCellIsInsideHull(hull, { r, c })) count++
    }
  }
  return count
}

export function HullStats({ hull }: { hull: HullCatalogEntry }) {
  const cells = useMemo(() => deckCells(hull), [hull])
  const { maxWeight } = designHullSize(hull.templateId)
  return <span className="sd-hull-stats">
    <span>耐久<b>{hull.hp.toLocaleString('ja-JP')}</b></span>
    <span>基本装甲<b>{hull.armor}</b></span>
    <span>重量上限<b>{maxWeight.toLocaleString('ja-JP')} t</b></span>
    <span>甲板<b>{cells.toLocaleString('ja-JP')} マス</b></span>
    <span>基準速力<b>{(hull.maxSpeed * KNOTS_PER_UNIT).toFixed(1)} kt</b></span>
    <span>基準旋回<b>{(hull.turnRate * 1000).toFixed(1)}</b></span>
  </span>
}
