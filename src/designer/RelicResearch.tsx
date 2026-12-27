import { relics, type CampaignProgress } from '../game/campaign/progress'
import './RelicResearch.css'

interface Props {
  progress: CampaignProgress
  onChange: (next: CampaignProgress) => void
}

export function RelicResearch({ progress, onChange }: Props) {
  const owned = relics.filter(item => progress.owned.includes(item.id))
  const equipped = owned.find(item => item.id === progress.equipped)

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
    <h3>ボス撃沈報酬</h3>
    <p>弩級旗艦・超兵器を撃沈すると、任務の成否にかかわらず戦果画面で未所持の装備を1つ獲得します。同じ海域の再挑戦も対象です。</p>
    <div className="sd-relic-grid">
      {[...owned, ...relics.filter(item => !progress.owned.includes(item.id))].map(item => {
        const unlocked = progress.owned.includes(item.id)
        return <div key={item.id} data-owned={unlocked}>
          <strong>{item.name}</strong>
          <p>{item.detail}</p>
          {unlocked ? equipButton(item) : <span>未入手</span>}
        </div>
      })}
    </div>
  </div>
}
