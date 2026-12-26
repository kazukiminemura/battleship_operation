import { useMemo } from 'react'
import { canAttackSubmarine } from '../game/simulation/anti-submarine'
import { armamentPrice } from './armament-cost'
import { starterWeapons } from '../game/data/weapon-catalog'
import { starterMine } from '../game/data/weapon-branches'
import { isSharedDeckPart } from './design-area'
import { PartSymbol } from './PartDrawing'
import type { HLGPartDefinition } from './hlg-system'
import type { calcStats } from './data'
import { HLG_PART_BY_ID, hlgDesignToLoadout } from './hlg-system'
import { quickOutfit } from './quick-outfit'
import './QuickDesign.css'

type Role = Parameters<typeof quickOutfit>[2]
type Stats = ReturnType<typeof calcStats>

const options = [
  ['gun', '主砲', '敵艦を砲撃'],
  ['aa', '対空砲', '敵機を迎撃'],
  ['torpedo', '魚雷', '大型艦を雷撃'],
  ['mine', '触発機雷', '着点を20秒封鎖・潜水艦にも有効'],
] as const

interface Props {
  stage: number
  cost: number
  credits: number
  hull: Parameters<typeof quickOutfit>[0]
  design: Parameters<typeof quickOutfit>[1]
  machinery: boolean
  areaParts: HLGPartDefinition[]
  selectedId: string | null
  onPick: (part: HLGPartDefinition, event?: React.PointerEvent<HTMLButtonElement>, height?: number, slot?: number) => void
  onAddPart: (part: HLGPartDefinition) => void
  stats: Stats
  lockedSlot: number | undefined
  onRefit: (slot: number) => void
  feedback: string
  onAdd: (role: Role) => void
  onAuto: () => void
}

export function QuickDesign({ stage, cost, credits, hull, design, machinery, areaParts, selectedId, onPick, onAddPart, stats, lockedSlot, onRefit, feedback, onAdd, onAuto }: Props) {
  const spare = Math.floor(stats.maxWeight - stats.totalWeight)
  const shortage = cost - credits
  const status = shortage > 0 ? `資金不足　あと ${shortage.toLocaleString('ja-JP')} 必要`
    : !stats.canDeploy ? '出撃前に修正が必要です'
    : cost > 0 ? '購入すると出撃できます' : '✓ このまま出撃できます'
  const suggestMine = stage === 4 && !machinery && !hlgDesignToLoadout(hull, design).some(weapon => canAttackSubmarine(weapon.id))
  const choices = useMemo(() => {
    const structures = areaParts.filter(part => machinery || isSharedDeckPart(part.category)).map(part => ({
      part, label: part.name, hint: part.weight + ' t', role: null, added: undefined, price: '',
    }))
    if (machinery) return structures
    const weapons = options.map(([role, label, hint]) => {
      const result = stats.canDeploy && quickOutfit(hull, design, role)
      const added = result && 'added' in result ? result.added : undefined
      // A bare hull can still accept parts even when automatic outfitting is unavailable.
      const starter = role === 'mine' ? starterMine : 'part.weapon.' + starterWeapons[role].id
      const part = HLG_PART_BY_ID[added?.partId ?? starter]!
      const price = '単価 ' + armamentPrice(part, added?.barrels ?? 1).toLocaleString('ja-JP')
      return { part, label, hint, role, added, price }
    })
    return [...weapons, ...structures]
  }, [hull, design, machinery, areaParts, stats.canDeploy])
  return (
    <section className="sd-quick" aria-label="かんたん設計ガイド">
      <h3>部品を選ぶ <small>自動で1基</small></h3>
      <div className="sd-quick-choices">
        {choices.map(({ part, label, hint, role, added, price }) => (
          <div key={role ?? part.partId} className="sd-quick-row">
            <button type="button" className="sd-block" aria-pressed={selectedId === part.partId}
              aria-label={label + 'を配置'} aria-description={price || hint} title={part.name + ' ／ ' + hint}
              onPointerDown={event => onPick(part, event, added?.mountHeight, added?.weaponSlot)}
              onClick={() => onPick(part, undefined, added?.mountHeight, added?.weaponSlot)}>
              <PartSymbol part={part} />
              <b>{label}</b><small>{price || hint}</small>
            </button>
            <button type="button" className="sd-one" disabled={!!role && !stats.canDeploy}
              data-placement-action="" onClick={() => role ? onAdd(role) : onAddPart(part)}
              aria-label={label + 'を1基追加'} aria-description={price || hint} title={label + 'を自動で1基追加'}>＋</button>
          </div>
        ))}
      </div>
      <div className="sd-quick-info" role="status" data-feedback={!!feedback}>
        {feedback}
      </div>
      <button type="button" className="sd-quick-auto" data-placement-action="" onClick={onAuto} aria-label="おまかせ">
        <b>おまかせ</b><span>兵装・機関・艦橋を再配置</span>
      </button>
      <div className="sd-quick-ready" data-ready={stats.canDeploy && shortage <= 0}>
        <strong>{status}</strong>
        {cost > 0 && <p>装備費 {cost.toLocaleString('ja-JP')}　{shortage > 0 ? '兵装を減らしてください。' : '「出撃」で購入内容を確認'}</p>}
        {!stats.canDeploy ? <p>{stats.warnings[0]}</p> : cost === 0 && <p>右上の「出撃」で作戦説明へ進みます。</p>}
        {lockedSlot != null && <button type="button" aria-haspopup="dialog" onClick={() => onRefit(lockedSlot)}>
          スロット{lockedSlot + 1}を換装
        </button>}
        {suggestMine && <p>第4海域では潜水艦が出現します。「触発機雷」を追加すると潜航中も攻撃できます。</p>}
      </div>
      <div className="sd-quick-capacity">
        <span>{spare >= 0 ? 'あと' : '超過'} <b>{Math.abs(spare).toLocaleString()} t</b></span>
        <span>速力 <b>{stats.speed.toFixed(1)} kt</b></span>
      </div>
    </section>
  )
}
