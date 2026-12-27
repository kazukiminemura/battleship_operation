import { useMemo } from 'react'
import { armamentPrice } from './armament-cost'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { isSharedDeckPart } from './design-area'
import { footprintLabel, PartSymbol } from './PartDrawing'
import type { calcStats } from './data'
import { HLG_PART_BY_ID, type HLGDesign, type HLGPartDefinition } from './hlg-system'
import { VitalPartBadge } from './VitalPartGuide'
import { quickOutfit, starterPartId, type QuickOutfitResult, type QuickRole } from './quick-outfit'
import './QuickDesign.css'

type Stats = ReturnType<typeof calcStats>

const options = [
  ['gun', '主砲', '敵艦を砲撃'],
  ['aa', '対空砲', '敵機を迎撃'],
  ['torpedo', '魚雷', '大型艦を雷撃'],
  ['mine', '触発機雷', '着点を20秒封鎖・潜水艦にも有効'],
] as const

interface Props {
  hull: HullCatalogEntry
  design: HLGDesign
  machinery: boolean
  areaParts: HLGPartDefinition[]
  selectedId: string | null
  onPick: (part: HLGPartDefinition, event?: React.PointerEvent<HTMLButtonElement>, height?: number, slot?: number) => void
  onAddPart: (part: HLGPartDefinition) => void
  stats: Stats
  feedback: string
  onAdd: (role: QuickRole, result: QuickOutfitResult) => void
}

export function PartShortcuts({ hull, design, machinery, areaParts, selectedId, onPick, onAddPart, stats, feedback, onAdd }: Props) {
  const choices = useMemo(() => {
    const structures = areaParts.filter(part => machinery || isSharedDeckPart(part.category)).map(part => ({
      part, label: part.name, hint: isSharedDeckPart(part.category) ? `${footprintLabel(part)}マス　${part.weight}t` : part.weight + ' t',
      role: null, result: undefined, added: undefined, price: '',
    }))
    if (machinery) return structures
    const weapons = options.map(([role, label, hint]) => {
      const result = stats.canDeploy ? quickOutfit(hull, design, role, true, areaParts) : undefined
      const added = result && 'added' in result ? result.added : undefined
      // A bare hull can still accept parts even when automatic outfitting is unavailable.
      const part = HLG_PART_BY_ID[added?.partId ?? starterPartId(role)]!
      const price = '単価 ' + armamentPrice(part, added?.barrels ?? 1).toLocaleString('ja-JP')
      return { part, label, hint, role, result, added, price }
    })
    return [...weapons, ...structures]
  }, [hull, design, machinery, areaParts, stats.canDeploy])
  return (
    <section className="sd-quick" aria-label="部品の追加">
      <h3>部品を選ぶ <small>自動で1基</small></h3>
      <div className="sd-quick-choices">
        {choices.map(({ part, label, hint, role, result, added, price }) => (
          <div key={role ?? part.partId} className="sd-quick-row">
            <button type="button" className="sd-block" aria-pressed={selectedId === part.partId}
              aria-label={label + 'を配置'} aria-description={price || hint} title={part.name + ' ／ ' + hint}
              onPointerDown={event => onPick(part, event, added?.mountHeight, added?.weaponSlot)}
              onClick={() => onPick(part, undefined, added?.mountHeight, added?.weaponSlot)}>
              <PartSymbol part={part} />
              <b>{label}</b><small><VitalPartBadge part={part} />{price || hint}</small>
            </button>
            <button type="button" className="sd-one" disabled={!!role && !result}
              data-placement-action="" onClick={() => role ? result && onAdd(role, result) : onAddPart(part)}
              aria-label={label + 'を1基追加'} aria-description={price || hint} title={label + 'を自動で1基追加'}>＋</button>
          </div>
        ))}
      </div>
      <div className="sd-quick-info" role="status" data-feedback={!!feedback}>
        {feedback}
      </div>
    </section>
  )
}

interface StatusProps {
  stats: Stats
  cost: number
  credits: number
  lockedSlot?: number
  onRefit: (slot: number) => void
  feedback: string
}

export function QuickStatus({ stats, cost, credits, lockedSlot, onRefit, feedback }: StatusProps) {
  const shortage = cost - credits
  const message = !stats.canDeploy ? stats.warnings[0]
    : shortage > 0 ? `資金不足　あと ${shortage.toLocaleString('ja-JP')} 必要`
    : cost > 0 ? '「出撃」で購入内容を確認' : '✓ このまま出撃できます'
  return <>
    <div className="sd-quick-ready" data-ready={stats.canDeploy && shortage <= 0}>
      {message}
      {lockedSlot != null && <button type="button" aria-haspopup="dialog" onClick={() => onRefit(lockedSlot)}>
        スロット{lockedSlot + 1}を換装
      </button>}
    </div>
    {feedback && <span className="sd-quick-info" role="status" data-feedback="true">{feedback}</span>}
    <span className="sd-quick-capacity">速力 <b>{stats.speed.toFixed(1)} kt</b></span>
  </>
}
