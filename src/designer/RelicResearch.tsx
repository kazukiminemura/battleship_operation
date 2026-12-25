import { developPrototype, newCareer, nightTarget, prototypes } from '../game/campaign/career'
import { relics, type CampaignProgress } from '../game/campaign/progress'
import './RelicResearch.css'

interface Props {
  progress: CampaignProgress
  onChange: (next: CampaignProgress) => void
}

export function RelicResearch({ progress, onChange }: Props) {
  const { scrap, plans } = progress.career ?? newCareer()
  const owned = relics.filter(item => progress.owned.includes(item.id))
  const equipped = owned.find(item => item.id === progress.equipped)
  const rewards = owned.filter(item => !prototypes.some(p => p.id === item.id))
  const next = relics.find(item => item.stage && !progress.owned.includes(item.id))

  function equipButton(item: { id: string; name: string }) {
    const active = equipped?.id === item.id
    const action = active ? '解除' : equipped ? '換装' : '搭載'
    return <button type="button" data-relic={item.id} aria-pressed={active} aria-label={item.name + 'を' + action}
      onClick={() => onChange({ ...progress, equipped: active ? null : item.id })}>
      {active ? '搭載中・解除' : action}
    </button>
  }

  return <div className="sd-relics">
    <div className="sd-relic-slot" role="status">
      <div><h3>自艦のレア装備　{equipped ? 1 : 0} / 1</h3>
        <p>{equipped ? equipped.name + '　' + equipped.detail : '未搭載　所持している装備を1つ搭載できます。'}</p>
      </div>
      <span>所持 {owned.length} / {relics.length}</span>
    </div>
    <div className="sd-campaign-label">
      <h3>回収部品・試作開発</h3>
      <span aria-live="polite">部品 {scrap}　設計図 {plans}</span>
    </div>
    <p>勝利時に撃沈1隻につき部品1点、超兵器1隻につき設計図1枚を回収します。</p>
    <div className="sd-prototypes">
      {prototypes.map(part => {
        const built = progress.owned.includes(part.id)
        const missing = [
          scrap < part.scrap && '部品' + (part.scrap - scrap) + '点',
          plans < part.plans && '設計図' + (part.plans - plans) + '枚',
        ].filter(Boolean).join('・')
        return <div key={part.id} data-owned={built}>
          <strong>{part.name}</strong>
          <p>{part.detail}</p>
          <span>{built ? '✓ 開発済み' : '部品 ' + part.scrap + '点 ／ 設計図 ' + part.plans + '枚'}</span>
          {built ? equipButton(part) :
            <button type="button" disabled={!!missing} aria-label={part.name + 'を試作する'}
              onClick={() => onChange(developPrototype(progress, part.id))}>
              {missing ? 'あと' + missing : '試作する'}
            </button>}
        </div>
      })}
    </div>
    <h3>海域報酬・回収装備</h3>
    {next && <p>次の初勝利報酬　第{next.stage}海域　{next.name}</p>}
    <p>敵艦からの回収や、周回夜戦で異なる{nightTarget}海域に勝利することでも入手できます。</p>
    {rewards.map(item => <div className="sd-campaign-row" key={item.id}>
      <div><strong>{item.name}</strong><p>{item.detail}</p></div>
      {equipButton(item)}
    </div>)}
  </div>
}
