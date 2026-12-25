import type { calcStats } from './data'
import type { quickOutfit } from './quick-outfit'
import './QuickDesign.css'

type Role = Parameters<typeof quickOutfit>[2]
type Stats = ReturnType<typeof calcStats>

const options = [
  ['gun', '主砲', '敵艦を砲撃'],
  ['aa', '対空砲', '敵機を迎撃'],
  ['torpedo', '魚雷', '大型艦を雷撃'],
] as const

interface Props {
  stats: Stats
  feedback: string
  onAdd: (role: Role) => void
  onAuto: () => void
  onReset: () => void
}

export function QuickDesign({ stats, feedback, onAdd, onAuto, onReset }: Props) {
  const spare = Math.floor(stats.maxWeight - stats.totalWeight)
  return (
    <section className="sd-quick" aria-label="かんたん設計ガイド">
      <div className="sd-quick-ready" data-ready={stats.canDeploy}>
        <strong>{stats.canDeploy ? '✓ このまま出撃できます' : '出撃前に修正が必要です'}</strong>
        <p>{stats.canDeploy ? '右上の「出撃」で作戦説明へ進みます。' : stats.warnings[0]}</p>
        {!stats.canDeploy && <button type="button" onClick={onReset}>標準配置に戻す</button>}
      </div>
      <button type="button" className="sd-quick-auto" onClick={onAuto} aria-label="おまかせ">
        <b>おまかせ</b><span>兵装・機関・艦橋をまとめて再配置</span>
      </button>
      <div className="sd-quick-info" role="status" data-feedback={!!feedback}>
        {feedback || '装甲と補助兵装は残ります。変更は「取り消し」で戻せます。'}
      </div>
      <h3>兵装を自動で追加 <small>1回に1基</small></h3>
      <div className="sd-quick-choices">
        {options.map(([role, label, hint]) =>
          <button key={role} type="button" onClick={() => onAdd(role)} aria-label={label + 'を1基追加'}>
            <b>{label}</b><span>{hint}</span><i aria-hidden="true">＋</i>
          </button>)}
      </div>
      <div className="sd-quick-capacity">
        <span>{spare >= 0 ? 'あと' : '超過'} <b>{Math.abs(spare).toLocaleString()} t</b></span>
        <span>速力 <b>{stats.speed.toFixed(1)} kt</b></span>
      </div>
    </section>
  )
}
