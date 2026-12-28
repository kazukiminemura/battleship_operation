import { useMemo, useState } from 'react'
import { armamentPrice } from './armament-cost'
import { availableSlot, weaponSlotItems } from './weapon-slots'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { isSharedDeckPart } from './design-area'
import { footprintLabel, PartSymbol } from './PartDrawing'
import type { calcStats } from './data'
import { calculateHLGStats, hlgGridSpec, modelRestriction, placementRotation, slotBarrels, HLG_PART_BY_ID, type HLGCell, type HLGDesign, type HLGPartDefinition, type HLGRotation } from './hlg-system'
import { makePlacementComponents } from './design-placement'
import { returnNuclearFunnels } from './funnel-stock'
import { VitalPartBadge } from './VitalPartGuide'
import { quickOutfit, starterPartId, type QuickOutfitResult, type QuickRole } from './quick-outfit'
import './QuickDesign.css'

type Stats = ReturnType<typeof calcStats>

interface SpeedPreviewProps {
  hull: HullCatalogEntry
  design: HLGDesign
  part: HLGPartDefinition
  cell: HLGCell
  current: number
  mirror?: boolean
  rotation?: HLGRotation
}

function previewAddition({ hull, design, part, cell, current, mirror, rotation }: SpeedPreviewProps) {
  const facing = placementRotation(hlgGridSpec(hull), part, cell, rotation)
  const added = makePlacementComponents(hull, design, part, cell, facing, undefined, mirror ?? false)
  if (!added.length) return
  const next = returnNuclearFunnels(design, { ...design, components: [...design.components, ...added] })
  const stats = calculateHLGStats(hull, next)
  // Compare displayed tenths so the difference matches the header after placement.
  const speed = stats.speed.toFixed(1)
  const delta = Number(speed) - Number(current.toFixed(1))
  return { count: added.length, speed, delta, needsExhaust: stats.smokeProvided < stats.smokeRequired }
}

function signedDelta(delta: number) {
  return (delta > 0 ? '+' : delta === 0 ? '±' : '') + delta.toFixed(1)
}

export function MachineryAdvice({ hull, design, areaParts, automaticCell, stats }: Pick<Props, 'hull' | 'design' | 'areaParts' | 'automaticCell' | 'stats'>) {
  const options = useMemo(() => {
    const installed = new Set(design.components.map(item => item.partId))
    return (['boiler', 'turbine'] as const).map(type => {
      const models = areaParts.filter(p => p.engineType === type)
      const part = models.find(p => installed.has(p.partId)) ?? models.at(-1)
      const name = part?.name ?? (type === 'boiler' ? 'ボイラー' : 'タービン')
      if (!part) return { name, reason: '未開発' }
      if (modelRestriction(design, part)) return { name, reason: '併用不可' }
      if (stats.totalWeight + part.weight > stats.maxWeight) return { name, reason: '重量超過' }
      const cell = automaticCell(part)
      const preview = cell && previewAddition({ hull, design, part, cell, current: stats.speed })
      return preview ? { name, preview } : { name, reason: '配置不可' }
    })
  }, [hull, design, areaParts, automaticCell, stats])
  const best = Math.max(0, ...options.map(option => option.preview?.delta ?? 0))
  return <span className="sd-machinery-advice" role="group" aria-label="機関を1基追加した場合の速力差">
    <strong>1基追加</strong>
    {options.map(({ name, preview, reason }) => {
      const delta = preview?.delta ?? 0
      return <span key={name} data-change={delta > 0 ? 'up' : delta < 0 ? 'down' : undefined}>
        {delta > 0 && delta === best && <b>推奨 </b>}{name} {preview ? signedDelta(delta) + ' kt' : reason}
        {preview?.needsExhaust && <small> 排煙不足</small>}
      </span>
    })}
    {!best && options.some(o => o.preview) && <strong>1基では増速なし</strong>}
  </span>
}

export function SpeedPreview({ hull, design, part, cell, current, mirror, rotation }: SpeedPreviewProps) {
  const preview = useMemo(() => previewAddition({ hull, design, part, cell, current, mirror, rotation }),
    [hull, design, part, cell, current, mirror, rotation])
  if (!preview) return null
  const { delta } = preview
  return <span className="sd-speed-preview" data-change={delta > 0 ? 'up' : delta < 0 ? 'down' : undefined}>
    {mirror != null && '候補'}{preview.count}基 → {preview.speed} kt ({signedDelta(delta)})
  </span>
}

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
  automaticCell: (part: HLGPartDefinition) => HLGCell | null
  stats: Stats
  feedback: string
  onAdd: (role: QuickRole, result: QuickOutfitResult) => void
}

export function PartShortcuts({ hull, design, machinery, areaParts, selectedId, onPick, onAddPart, automaticCell, stats, feedback, onAdd }: Props) {
  const [previewPart, setPreviewPart] = useState<HLGPartDefinition | null>(null)
  const cell = useMemo(() => previewPart && automaticCell(previewPart), [previewPart, automaticCell])
  const choices = useMemo(() => {
    const structures = areaParts.filter(part => machinery || isSharedDeckPart(part.category)).map(part => ({
      part, label: part.name, hint: part.engineType || isSharedDeckPart(part.category) ? `${footprintLabel(part)}マス　${part.weight}t` : part.weight + ' t',
      role: null, result: undefined, added: undefined, price: undefined,
    }))
    if (machinery) return structures
    const slots = weaponSlotItems(design)
    const weapons = options.map(([role, label, hint]) => {
      const result = stats.canDeploy ? quickOutfit(hull, design, role, true, areaParts) : undefined
      const added = result && 'added' in result ? result.added : undefined
      // A bare hull can still accept parts even when automatic outfitting is unavailable.
      const part = HLG_PART_BY_ID[added?.partId ?? starterPartId(role)]!
      const barrels = added?.barrels ?? slotBarrels(design, part, availableSlot(slots, part) ?? undefined)
      const price = '単価 ' + armamentPrice(part, barrels).toLocaleString('ja-JP')
      return { part, label, hint, role, result, added, price }
    })
    return [...weapons, ...structures]
  }, [hull, design, machinery, areaParts, stats.canDeploy])
  return (
    <section className="sd-quick" aria-label="部品の追加">
      <h3>部品を選ぶ <small>自動で1基</small></h3>
      <div className="sd-quick-choices">
        {choices.map(({ part, label, hint, role, result, added, price: description = hint }) => (
          <div key={role ?? part.partId} className="sd-quick-row">
            <button type="button" className="sd-block" aria-pressed={selectedId === part.partId}
              aria-label={label + 'を配置'} aria-description={description} title={part.name + ' ／ ' + hint}
              onPointerDown={event => onPick(part, event, added?.mountHeight, added?.weaponSlot)}
              onClick={() => onPick(part, undefined, added?.mountHeight, added?.weaponSlot)}>
              <PartSymbol part={part} />
              <b>{label}</b><small>{previewPart === part && cell
                ? <SpeedPreview hull={hull} design={design} part={part} cell={cell} current={stats.speed} />
                : <><VitalPartBadge part={part} />{description}</>}</small>
            </button>
            <button type="button" className="sd-one" disabled={!!role && !result}
              onPointerEnter={() => part.engineType && setPreviewPart(part)} onPointerLeave={() => setPreviewPart(null)}
              onFocus={() => part.engineType && setPreviewPart(part)} onBlur={() => setPreviewPart(null)}
              data-placement-action="" onClick={() => role ? result && onAdd(role, result) : onAddPart(part)}
              aria-label={label + 'を1基追加'} aria-description={description} title={label + 'を自動で1基追加'}>＋</button>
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
