import type { PlayerShipType } from '../game/data/masterdata'
import { useRef, type ReactNode } from 'react'
import { ResearchTree } from './ResearchTree'
import { CareerPanel, DifficultyPicker } from './CareerPanel'
import type { HLGDesign } from './hlg-system'
import { escortProjects } from '../game/simulation/escorts'
import { operationBrief } from '../game/simulation/operations'
import { relics, type CampaignProgress } from '../game/campaign/progress'
import { campaignStages } from '../game/data/campaign-stages'
import { campaignStory } from '../game/data/campaign-story'
import { campaignPhases, phaseFor } from '../game/data/campaign-phases'
import './CampaignPanel.css'

interface Props {
  design: HLGDesign
  shipType: PlayerShipType
  progress: CampaignProgress
  onChange: (next: CampaignProgress) => void
  saveFailed: boolean
}

const baseEscortOptions = [
  { id: 'guard', label: '護衛', attack: '対艦砲撃' },
  { id: 'aa', label: '防空', attack: '対空射撃' },
  { id: 'torpedo', label: '雷撃', attack: '魚雷攻撃' },
] as const
const escortStations = ['左後方', '右後方', '後方']
const escortName = (label: string) => label.endsWith('艦') ? label : label + '艦'

interface DialogProps {
  id: 'sea' | 'fleet' | 'tech'
  title: string
  summary: ReactNode
  status?: ReactNode
  saveFailed: boolean
  children: ReactNode
}

function CampaignDialog({ id, title, summary, status, children, saveFailed }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = 'sd-' + id + '-heading'
  return <>
    <button type="button" className="sd-campaign-open" data-panel={id} aria-haspopup="dialog"
      onKeyDown={event => { if (event.code === 'Space') event.stopPropagation() }}
      onClick={() => dialog.current?.showModal()}>
      {title} {summary}
    </button>
    <dialog className="sd-campaign" ref={dialog} aria-labelledby={heading}>
      <header>
        <h2 id={heading}>{title}</h2>
        {status && <span aria-live="polite">{status}</span>}
        <button type="button" className="sd-campaign-close" onClick={() => dialog.current?.close()}>閉じる</button>
      </header>
      {saveFailed && <p role="alert">進行状況を保存できませんでした。再読み込みすると今回の変更が失われる場合があります。</p>}
      {children}
    </dialog>
  </>
}

export function CampaignPanel({ shipType, progress, onChange, saveFailed, design }: Props) {
  const { stage, unlocked, bestScores, equipped, escorts } = progress
  const phase = phaseFor(stage)
  const story = campaignStory[stage - 1]!
  const operation = operationBrief(stage)
  const credits = progress.credits.toLocaleString('ja-JP')
  const owned = relics.filter(relic => progress.owned.includes(relic.id))
  const developed = escortProjects.filter(role => progress.equipment.includes(role.id))
  const escortOptions = [...baseEscortOptions, ...developed]
  return <nav className="sd-campaign-nav" aria-label="作戦準備">
    <CampaignDialog id="sea" title="出撃海域" saveFailed={saveFailed}
      summary={<strong>第{stage}海域<span className="sd-area-name">　{story.area}</span></strong>}>
      <section>
        <div className="sd-campaign-label">
          <label htmlFor="sd-campaign-stage">海域を選択</label>
          <span>到達 {unlocked} / {campaignStages.length}　周回 {progress.laps + 1}</span>
        </div>
        <select id="sd-campaign-stage" aria-label="出撃海域" value={stage}
          onChange={event => onChange({ ...progress, stage: Number(event.target.value) })}>
          {campaignPhases.filter(p => p.first <= unlocked).map(p => (
            <optgroup key={p.number} label={`第${p.number}フェーズ　${p.name}　${p.first}〜${p.last}海域`}>
              {campaignStages.slice(p.first - 1, Math.min(p.last, unlocked)).map(area => (
                <option key={area.stage} value={area.stage}>第{area.stage}海域　{campaignStory[area.stage - 1]!.area}　{campaignStory[area.stage - 1]!.title}</option>
              ))}
            </optgroup>
          ))}
        </select>
        <div className="sd-operation" aria-live="polite">
          <h3>{story.area}　{story.title}</h3>
          <p>{story.briefing}</p>
          {operation && <p><strong>作戦目標</strong>　{operation}</p>}
        </div>
        <p>第{phase.number}フェーズ　{phase.name}　／　最高スコア　{(bestScores[stage - 1] ?? 0).toLocaleString('ja-JP')}</p>
      </section>
      <DifficultyPicker progress={progress} onChange={onChange} />
    </CampaignDialog>
    <CampaignDialog id="fleet" title="艦隊編成" saveFailed={saveFailed}
      summary={<strong>{escorts.length}/{escortStations.length}</strong>}>
      <section aria-labelledby="sd-escort-heading">
        <div className="sd-campaign-label">
          <h3 id="sd-escort-heading">僚艦</h3>
          <span aria-live="polite">自艦 1隻 ＋ 僚艦 {escorts.length} / {escortStations.length}隻</span>
        </div>
        <p>技術開発 → 改装・僚艦 → 僚艦　{developed.length} / {escortProjects.length} 開発済み</p>
        <div className="sd-escort-grid sd-escort-options">
          {escortOptions.map(role => (
            <button key={role.id} type="button" data-escort={role.id} disabled={escorts.length >= escortStations.length}
              aria-label={escortName(role.label) + 'を追加　' + role.attack}
              onClick={() => onChange({ ...progress, escorts: [...escorts, role.id] })}>
              <b>＋ {role.label}</b><small>{role.attack}</small>
            </button>
          ))}
        </div>
        <div className="sd-escort-grid">
          {escortStations.map((station, index) => {
            const role = escortOptions.find(option => option.id === escorts[index])
            return role
              ? <button key={index} type="button" data-remove-escort={index}
                  aria-label={`僚艦${index + 1}　${station}の${escortName(role.label)}を外す`}
                  onClick={() => onChange({ ...progress, escorts: escorts.filter((_, i) => i !== index) })}>
                  <b>{index + 1}　{station}</b><small>{role.label}を外す</small>
                </button>
              : <span key={index}>{index + 1}　{station}<small>空き</small></span>
          })}
        </div>
        <p>{escorts.length === escortStations.length ? '入れ替えるには僚艦を外してください。'
          : escorts.length ? '同じ役割の僚艦も追加できます。' : '現在は単艦で出撃します。役割を選んで僚艦を追加できます。'}</p>
      </section>
      <section>
        <div className="sd-campaign-label"><h3>レア装備</h3><span>所持 {owned.length} / {relics.length}　搭載 {equipped ? 1 : 0} / 1</span></div>
        {owned.length < relics.length && <p>第{relics.map(r => r.stage).filter(Boolean).join('・')}海域の初勝利、敵艦からの回収、試作開発、周回夜戦で入手できます。</p>}
        {owned.map(relic => {
          const active = equipped === relic.id
          const action = active ? '解除' : equipped ? '換装' : '搭載'
          return <div className="sd-campaign-row" key={relic.id}>
            <div><strong>{relic.name}</strong>{active && <span className="sd-campaign-bonus">搭載中</span>}<p>{relic.detail}</p></div>
            <button type="button" data-relic={relic.id} aria-pressed={active} aria-label={relic.name + 'を' + action}
              onClick={() => onChange({ ...progress, equipped: active ? null : relic.id })}>{action}</button>
          </div>
        })}
      </section>
      <CareerPanel design={design} progress={progress} onChange={onChange} />
    </CampaignDialog>
    <CampaignDialog id="tech" title="技術開発" saveFailed={saveFailed}
      summary={<strong>資金 {credits}</strong>} status={<>資金 <strong>{credits}</strong></>}>
      <ResearchTree shipType={shipType} progress={progress} onChange={onChange} />
    </CampaignDialog>
  </nav>
}
