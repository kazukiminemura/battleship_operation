import { useLayoutEffect, useMemo, useRef } from 'react'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { refitEngines } from './engine-refit'
import { calculateHLGStats, type HLGDesign, type HLGPartDefinition, type HLGStats } from './hlg-system'
import { footprintLabel } from './PartDrawing'
import { comparedNumber } from './performance-delta'

interface Props {
  hull: HullCatalogEntry
  design: HLGDesign
  current: HLGPartDefinition
  count: number
  stats: HLGStats
  choices: HLGPartDefinition[]
  onApply: (part: HLGPartDefinition, next: HLGDesign, result: HLGStats) => void
  onClose: () => void
}

function metric(value: number, before: number, unit: 'kt' | 't') {
  const weight = unit === 't'
  const round = (n: number) => weight ? Math.round(n) : Number(n.toFixed(1))
  const current = round(value), previous = round(before)
  const text = (weight ? current.toLocaleString('ja-JP') : current.toFixed(1)) + ' ' + unit
  return current === previous ? <b>{text} (±0)</b> : comparedNumber(current, previous, text, weight)
}

export function EngineUpgradeDialog({ hull, design, current, count, stats, choices, onApply, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => { dialog.current?.showModal() }, [])
  // Only plan upgrades while the comparison is open. Apply the exact layout shown.
  const candidates = useMemo(() => choices.map(part => {
    const next = refitEngines(hull, design, part)
    return { part, next, result: next && calculateHLGStats(hull, next) }
  }), [hull, design, choices])
  return <dialog ref={dialog} className="sd-refit sd-engine-upgrade" aria-label="機関の一括換装" onClose={onClose}>
    <header>
      <strong>機関の一括換装　全{count}基</strong>
      <button type="button" onClick={() => dialog.current?.close()}>閉じる</button>
    </header>
    <div className="sd-refit-current">
      <strong>現在　{current.name} ×{count}</strong>
      <span>速力 {stats.speed.toFixed(1)} kt　総重量 {Math.round(stats.totalWeight).toLocaleString('ja-JP')} t</span>
    </div>
    <div className="sd-refit-options">
      {candidates.map(({ part, next, result }) =>
        <button key={part.partId} type="button" disabled={!next} data-engine={part.partId}
          onClick={() => {
            if (!next || !result) return
            dialog.current?.close()
            onApply(part, next, result)
          }}>
          <span className="sd-refit-row">
            <strong>{part.name}<small>{footprintLabel(part)}マス ／ 1基 {part.weight.toLocaleString('ja-JP')} t</small></strong>
            {result ? <>
              <span>速力 {metric(result.speed, stats.speed, 'kt')}</span>
              <span>総重量 {metric(result.totalWeight, stats.totalWeight, 't')}</span>
              <span>換装{result.smokeRequired > result.smokeProvided && <small>排煙不足</small>}</span>
            </> : <span className="sd-engine-unavailable">換装不可　空き・重量を確認</span>}
          </span>
        </button>)}
    </div>
  </dialog>
}
