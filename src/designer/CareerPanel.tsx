import { useState } from 'react'
import { crewLevel, designKey, developPrototype, difficultyOf, enemies, medals, newCareer,
  nightTarget, prototypeCost, salvage, type Difficulty, type ServiceRecord } from '../game/campaign/career'
import type { CampaignProgress } from '../game/campaign/progress'
import { hullById } from '../game/data/hull-catalog'
import { WEAPON_SHOP } from '../game/data/weapon-shop'
import type { HLGDesign } from './hlg-system'

interface Props {
  progress: CampaignProgress
  onChange: (progress: CampaignProgress) => void
}

export function DifficultyPicker({ progress, onChange }: Props) {
  const c = progress.career ?? newCareer()
  const mode = difficultyOf(progress)
  return <section>
    <div className="sd-campaign-label">
      <label htmlFor="sd-threat">作戦難度</label>
      <span>周回夜戦 {c.nightWins.length}海域制覇</span>
    </div>
    <select id="sd-threat" value={mode} onChange={event => onChange({
      ...progress, career: { ...c, difficulty: event.target.value as Difficulty },
    })}>
      <option value="normal">通常</option>
      <option value="elite">精鋭　敵艦火力 +25% ／ 勝利資金 +30%</option>
      <option value="night" disabled={!progress.laps}>周回夜戦　敵艦火力 +40% ／ 勝利資金 +60%</option>
    </select>
    <p>精鋭と周回夜戦ではレア回収率が2倍。難度は次回も引き継ぎます。</p>
    <p>{progress.laps ? '周回夜戦は夜間固定。第1海域は専用マップ「双礁水道」に変わります。' : '第30海域をクリアすると周回夜戦を解禁。'}
      異なる{nightTarget}海域の夜戦勝利で夜光照準器を入手します。</p>
    {c.nightWins.length > 0 && <p>夜戦制覇済み　{c.nightWins.join('・')} 海域</p>}
  </section>
}

function History({ record }: { record: ServiceRecord }) {
  const level = crewLevel(record)
  return <>
    <strong>{hullById.get(record.hull)?.name ?? record.hull}　{record.key.includes('#') && record.key.slice(-8)}</strong>
    <p>乗員 Lv.{level}（装填速度 +{(level - 1) * 2}%）　出撃 {record.sorties} ／ 勝利 {record.victories}</p>
    <p>撃沈 {record.kills}隻　超兵器 {record.bosses}隻　大破生還 {record.escapes}回</p>
    <p>勲章　{medals(record) || '未獲得'}</p>
  </>
}

export function CareerPanel({ progress, onChange, design }: Props & { design: HLGDesign }) {
  const c = progress.career ?? newCareer()
  const key = designKey(design, design.hullTemplateId)
  const current = c.records.find(r => r.key === key)
  const [expanded, setExpanded] = useState(false)
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const built = progress.owned.includes('prototype')
  const used = new Set(c.weapons)
  return <>
    <section className="sd-archive">
      <div className="sd-campaign-label"><h3>艦歴・勲章</h3><span>記録 {c.records.length}設計</span></div>
      {current ? <History record={current} /> : <strong>現設計は未出撃　乗員 Lv.1</strong>}
      <p>設計ごとに3勝で乗員が1段階成長。装填速度が2%ずつ上がります（最大 +8%）。</p>
      <details><summary>過去の設計と授章条件</summary>
        <p>不沈艦は残耐久20%以下で勝利、武勲艦は30隻撃沈、巨艦狩りは超兵器撃沈、歴戦の艦は12勝で授章。</p>
        {c.records.filter(r => r !== current).map(r => <div className="sd-log" key={r.key}><History record={r} /></div>)}
      </details>
    </section>
    <section>
      <div className="sd-campaign-label"><h3>回収部品・試作開発</h3><span>部品 {c.scrap}　設計図 {c.plans}</span></div>
      <p>勝利時に撃沈1隻につき部品1点、超兵器1隻につき設計図1枚を回収。</p>
      <div className="sd-campaign-row">
        <div><strong>試製二段徹甲弾</strong><p>主砲・副砲威力 +45%。開発後はレア装備で搭載。</p>
          {!built && <p>必要な部品 {prototypeCost.scrap}点 ／ 設計図 {prototypeCost.plans}枚</p>}</div>
        <button type="button" disabled={built || c.scrap < prototypeCost.scrap || c.plans < prototypeCost.plans}
          onClick={() => onChange(developPrototype(progress))}>{built ? '開発済み' : '試作する'}</button>
      </div>
    </section>
    <section className="sd-archive">
      <div className="sd-campaign-label"><h3>図鑑</h3>
        <span>達成率 {Math.floor(100 * (c.enemies.length + used.size) / (enemies.length + WEAPON_SHOP.length))}%</span></div>
      <details><summary>撃沈した敵艦　{c.enemies.length} / {enemies.length}</summary>
        <p>勝利時、撃沈1隻につき通常4%、精鋭・周回夜戦8%でレア装備を回収します。</p>
        {enemies.map(enemy => <p key={enemy.id}>
          {c.enemies.includes(enemy.id) ? '撃沈済' : '未撃沈'}　{enemy.name} ／ {salvage.find(s => s.id === enemy.loot)?.name}
        </p>)}
      </details>
      <details onToggle={event => setExpanded(event.currentTarget.open)}>
        <summary>実戦に持ち込んだ兵装　{used.size} / {WEAPON_SHOP.length}</summary>
        {expanded && <>
          <input type="search" value={query} placeholder="兵装名で検索" aria-label="図鑑の兵装名" onChange={event => setQuery(event.target.value)} />
          <select aria-label="兵装の記録" value={filter} onChange={event => setFilter(event.target.value)}>
            <option value="all">全兵装</option><option value="new">未登録</option><option value="used">登録済</option>
          </select>
          <div className="sd-codex" tabIndex={0}>
            {WEAPON_SHOP.filter(w => w.name.includes(query.trim()) && (filter === 'all' || used.has(w.id) === (filter === 'used')))
              .map(w => <p key={w.id}>{used.has(w.id) ? '登録済' : '未登録'}　<strong>{w.name}</strong> ／ {w.desc}</p>)}
          </div>
        </>}
      </details>
    </section>
  </>
}
