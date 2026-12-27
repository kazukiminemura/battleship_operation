import { CONCENTRATED_LIMIT } from './hlg-armor'
import { calcStats } from './data'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { HullStats } from './HullStats'
import { ARMOR_DEFENSE_OPTIONS, type HLGDesign, type ArmorDefenseKey } from './hlg-system'
import { systemRows } from './research-stats'
import { systemEffect } from '../game/data/system-ratings'
import { commandDelaySeconds } from '../game/simulation/command-delay'
import { commandedSystems, rankAt } from '../game/campaign/rank'

const defenseNote = '舷側は基本装甲に加算。甲板・水中の参考値は被害軽減に直接使われません。'

export function HLGStatsPanel({ hull, stats, totalScore }: { hull: HullCatalogEntry; stats: ReturnType<typeof calcStats>; totalScore: number }) {
  const systems = commandedSystems(stats.systems, totalScore)
  const rank = rankAt(totalScore)
  return (
    <div className="sd-stats">
      <div className="sd-section-title">船体の基準値</div>
      <HullStats hull={hull} />
      <div className="sd-section-title">兵装・射撃</div>
      <div className="sd-stats-grid">
        <StatRow label={`自動射撃待ち（指揮 ${systems.command}）`} value={`${commandDelaySeconds(systems.command).toFixed(2)} 秒`} color="#7dd3fc" />
        <StatRow label="総火力" value={stats.totalFirepower.toFixed(0)} color="#f97316" />
        <StatRow label="対空力" value={stats.totalAntiAir.toFixed(0)} color="#4ade80" />
        {stats.galleryPower > 0 && <StatRow label="うち自動対空" value={String(stats.galleryPower)} color="#4ade80" />}
        <StatRow label="砲の散布角縮小" value={`${stats.systems.accuracy / 2}%`} color="#38bdf8" />
      </div>
      <div className="sd-armor-note">指揮値 {systems.command}（装備 {stats.systems.command} ＋ {rank.name} {rank.commandBonus}、上限100）。初弾と手動射撃は待ちません。</div>
      <div className="sd-section-title">機関・機動</div>
      <div className="sd-stats-grid">
        <StatRow label="推定速力" value={`${stats.speed.toFixed(1)} kt`} color="#a78bfa" />
        <StatRow label="旋回性能" value={stats.turnRate.toFixed(1)} color="#fb923c" />
        <StatRow label="機関出力" value={`${stats.powerProvided}/${stats.powerRequired}`} color="#22c55e" />
        <StatRow label="排煙能力" value={stats.smokeRequired ? `${stats.smokeProvided}/${stats.smokeRequired}` : '不要'} color="#eab308" />
      </div>
      <div className="sd-section-title">防御・重量</div>
      <div className="sd-stats-grid">
        <StatRow label="装甲合計" value={`${hull.armor + stats.armorDefense}（舷側 +${stats.armorDefense}）`} color="#facc15" />
        <StatRow label="甲板 / 水中（参考）" value={`${stats.deckDefense} / ${stats.underwaterDefense}`} color="#38bdf8" />
        <StatRow label="装甲重量" value={`${stats.armorWeight.toLocaleString('ja-JP')} t`} color="#facc15" />
        <StatRow label="VP" value={`${stats.vitalPartRatio.toFixed(1)}% · ${stats.defenseScheme}`} color="#facc15" />
      </div>
      <div className="sd-armor-note">{defenseNote}</div>

      <section className="sd-system-totals" aria-label="艦船設備の合計">
        <div className="sd-section-title">艦船設備の合計</div>
        <p>散布界縮小率は最高値のみ有効です。項目を開くと現在の効果と上限を確認できます。</p>
        {systemRows(systems).map(row => <details key={row.key} data-system={row.key}>
          <summary>
            <span>{row.label}</span>
            <b>{row.total}</b>
            <span className="sd-system-meter" aria-hidden="true"><i style={{ width: `${row.value / row.limit * 100}%` }} /></span>
          </summary>
          <p>{row.value ? `現在　${systemEffect(row.key, row.value)}` : '現在は効果なし'}
            {row.value < row.limit && <><br />{row.maximum}</>}</p>
        </details>)}
      </section>

      <EngineBalancePanel stats={stats} />

      <div className="sd-section-title" style={{ marginTop: 16 }}>検証</div>
      {stats.warnings.length === 0 ? (
        <div className="sd-hlg-ok">出撃可能</div>
      ) : (
        <ul className="sd-hlg-warnings">
          {stats.warnings.slice(0, 8).map(warning => <li key={warning}>{warning}</li>)}
        </ul>
      )}
    </div>
  )
}

export function ArmorPlanPanel({
  design,
  stats,
  onChange,
}: {
  design: HLGDesign
  stats: ReturnType<typeof calcStats>
  onChange: (field: 'belt' | 'deck', value: ArmorDefenseKey) => void
}) {
  return (
    <div className="sd-armor-panel">
      <div className="sd-section-title">防御設定</div>
      {(['belt', 'deck'] as const).map(field => (
        <label className="sd-armor-field" key={field}>
          <span>{field === 'belt' ? '舷側防御' : '甲板防御'}</span>
          <select value={armorSelectValue(design.armorPlan[field])} onChange={event => onChange(field, event.target.value as ArmorDefenseKey)}>
            {ARMOR_DEFENSE_OPTIONS.map(option => (
              <option key={option.key} value={option.key}>{option.label}</option>
            ))}
          </select>
        </label>
      ))}
      <div className="sd-armor-summary">
        <div><span>VP</span><strong>{stats.vitalPartRatio.toFixed(1)}%</strong></div>
        <div><span>形式</span><strong>{stats.defenseScheme}</strong></div>
        <div><span>装甲重量</span><strong>{stats.armorWeight.toLocaleString()}t</strong></div>
        <div><span>舷側加算</span><strong>+{stats.armorDefense}</strong></div>
        <div><span>甲板（参考）</span><strong>{stats.deckDefense}</strong></div>
        <div><span>水中（参考）</span><strong>{stats.underwaterDefense}</strong></div>
      </div>
      <div className="sd-armor-note">
        {defenseNote}<br />
        VPは水色のひし形が付いた設備の最前端から最後端まで。{CONCENTRATED_LIMIT}%未満なら集中防御になります。<br />
        集中防御では艦首・艦尾への直撃時に装甲の軽減率が半減します。
      </div>
    </div>
  )
}

export function armorSelectValue(value: HLGDesign['armorPlan']['belt']): ArmorDefenseKey {
  if (typeof value === 'string') return value
  if (value <= 0) return 'none'
  if (value <= 3) return '10cm'
  if (value <= 6) return '12cm'
  if (value <= 8) return '14cm'
  if (value <= 10) return '15cm'
  if (value <= 15) return '20cm'
  if (value <= 20) return '25cm'
  if (value <= 25) return '31cm'
  if (value <= 30) return '36cm'
  if (value <= 38) return '38cm'
  if (value <= 47) return '41cm'
  if (value <= 58) return '43cm'
  if (value <= 70) return '46cm'
  if (value <= 77) return '51cm'
  if (value <= 83) return '56cm'
  return '61cm'
}

export function EngineBalancePanel({ stats }: { stats: ReturnType<typeof calcStats> }) {
  const boilerBalance = stats.powerProvided - stats.powerRequired
  const availableSteam = Math.max(0, Math.min(stats.steamSupply + stats.nuclearOutput, stats.powerProvided - stats.auxPowerRequired))
  const smokeBalance = stats.smokeProvided - stats.smokeRequired
  const boilerDemand = Math.max(1, stats.turbinePowerRequired + stats.auxPowerRequired)
  const smokeDemand = Math.max(1, stats.smokeRequired)
  return (
    <div className="sd-engine-balance">
      <div className="sd-section-title">機関バランス</div>
      <EngineBalanceRow
        label="機関出力"
        value={`${stats.boilerPowerProvided} / 要求 ${stats.turbinePowerRequired + stats.auxPowerRequired}`}
        balance={boilerBalance}
        ratio={stats.boilerPowerProvided / boilerDemand}
      />
      {stats.turbinePowerRequired > 0 && <EngineBalanceRow
        label="蒸気タービン"
        value={`供給可能 ${availableSteam} / 要求 ${stats.turbinePowerRequired}`}
        balance={availableSteam - stats.turbinePowerRequired}
        ratio={availableSteam / stats.turbinePowerRequired}
      />}
      <div className="sd-engine-note">推進力 {stats.shaftPower.toFixed(1)} ／ 速力 {stats.speed.toFixed(1)} kt</div>
      {stats.smokeRequired === 0 ? <div className="sd-engine-note">煙突不要</div> : <EngineBalanceRow
        label="煙突排煙"
        value={`${stats.smokeProvided} / 要求 ${stats.smokeRequired}`}
        balance={smokeBalance}
        ratio={stats.smokeProvided / smokeDemand}
      />}
      <div className="sd-engine-note">
        蒸気が不足するとタービンの出力が下がります。余った蒸気はタービンを増やすと活用できます。原子力とガスタービンは単独でも使えます。
      </div>
    </div>
  )
}

function EngineBalanceRow({
  label,
  value,
  balance,
  ratio,
}: {
  label: string
  value: string
  balance: number
  ratio: number
}) {
  const ok = balance >= 0
  return (
    <div className={`sd-engine-row${ok ? ' sd-engine-row--ok' : ' sd-engine-row--bad'}`}>
      <div className="sd-engine-head">
        <span className="sd-engine-label">{label}</span>
        <span className="sd-engine-value">{value}</span>
      </div>
      <div className="sd-engine-bar" aria-hidden="true">
        <div className="sd-engine-fill" style={{ width: `${Math.min(100, Math.max(0, ratio * 100))}%` }} />
      </div>
      <div className="sd-engine-balance-text">{ok ? `余裕 +${balance}` : `不足 ${Math.abs(balance)}`}</div>
    </div>
  )
}

function StatRow({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="sd-stat-row">
      <span className="sd-stat-label">{label}</span>
      <span className="sd-stat-value" style={{ color }}>{value}</span>
    </div>
  )
}
