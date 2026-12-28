import { enemyRoster } from '../game/ui/enemy-roster'
import { openingBrief } from '../game/data/enemy-formation'
import { approachFirepower, type Approach } from '../game/data/approach'
import { approachLabels } from '../game/ui/approach-labels'
import { masteryGoal, masteryValue } from '../game/campaign/mastery'
import type { PlayerShipType } from '../game/data/masterdata'
import { lazy, Suspense, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { sortieStage } from '../game/campaign/career'
import { OperationChart } from '../game/ui/operation-chart'
import { CareerPanel, DifficultyPicker } from './CareerPanel'
import type { HLGDesign } from './hlg-system'
import { escortProjects } from '../game/simulation/escorts'
import { escortShop } from '../game/data/escort-projects'
import { ResearchIcon } from './ResearchIcon'
import { stations } from '../game/simulation/escort-formation'
import { rankAt } from '../game/campaign/rank'
import { operationBrief } from '../game/simulation/operations'
import { approachPayout, assignPurchasedEscort, developedEscorts, eligibleEscorts, escortCount, escortReserve, relics, victoryPoints, type CampaignProgress } from '../game/campaign/progress'
import { campaignStages } from '../game/data/campaign-stages'
import { campaignStory } from '../game/data/campaign-story'
import { campaignPhases, phaseFor } from '../game/data/campaign-phases'
import { StationNav, type Destination, type Station } from './StationNav'
import './CampaignPanel.css'

const ResearchTree = lazy(() => import('./ResearchTree'))

interface Props {
  panel: Exclude<Station, 'design'>
  onSelect: (destination: Destination) => void
  design: HLGDesign
  shipType: PlayerShipType
  progress: CampaignProgress
  onChange: (next: CampaignProgress) => void
  saveFailed: boolean
  guide: ReactNode
  deployButton: ReactNode
}

const legacyEscorts = [
  { id: 'guard', label: '護衛艦' },
  { id: 'aa', label: '防空艦' },
  { id: 'torpedo', label: '雷撃艦' },
] as const
const stationRoles = [...legacyEscorts, ...escortProjects, ...escortShop]
const formationGrid = [
  7, 9, 8,
  3, '↑ 前方', 4,
  1, '自艦', 2,
  5, '↓ 後方', 6,
] as const

export function CampaignPanel({ panel, onSelect, progress, onChange, saveFailed, shipType, design, guide, deployButton }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  return <dialog className="sd-campaign" ref={dialog} aria-labelledby="sd-station-title"
    onCancel={event => { event.preventDefault(); onSelect('port') }}>
    <header>
      <StationNav current={panel} onSelect={onSelect} />
      <span className="sd-campaign-summary" aria-live="polite">
        {panel === 'sea' && <>第{progress.stage}海域</>}
        {panel === 'fleet' && <>僚艦 {escortCount(progress)} / {rankAt(progress.totalScore).escortLimit}</>}
        {panel === 'tech' && <>資金 <strong>{progress.credits.toLocaleString('ja-JP')}</strong></>}
      </span>
      {deployButton}
    </header>
    {guide}
    {saveFailed && <p role="alert">進行状況を保存できませんでした。再読み込みすると今回の変更が失われる場合があります。</p>}
    <div className={`sd-campaign-body sd-campaign-${panel}`}>
      {panel === 'sea' && <SeaOrders progress={progress} onChange={onChange} />}
      {panel === 'fleet' && <FleetOrders design={design} progress={progress} onChange={onChange} />}
      {panel === 'tech' && <Suspense fallback={<p role="status">技術開発を読み込み中…</p>}>
        <ResearchTree design={design} shipType={shipType} progress={progress} onChange={onChange} />
      </Suspense>}
    </div>
  </dialog>
}

function ChartPreview({ progress }: Pick<Props, 'progress'>) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const element = canvas.current!
    const ctx = element.getContext('2d')
    if (ctx) {
      const stage = sortieStage(progress, progress.stage)
      ctx.clearRect(0, 0, element.width, element.height)
      ctx.save()
      ctx.scale(2, 2)
      new OperationChart().draw(ctx, 0, 0, element.width / 2, element.height / 2, stage)
      ctx.restore()
    }
  }, [progress])
  return <canvas className="sd-route-preview" ref={canvas} width={1000} height={524}
    role="img" aria-label={`第${progress.stage}海域　進入経路　${approachLabels[progress.approach ?? 'standard']}`} />
}

function approachAdvice({ stage, owned, equipped }: CampaignProgress) {
  if (stage >= 50 && owned.includes('flagship-control') && equipped !== 'flagship-control')
    return '集中砲火には煙幕と変針を。技術開発のレア装備で「旗艦の火器管制装置」を搭載すると最大耐久が15%上がります。'
  if (stage >= 31) return '敵は進路を予測します。変針や煙幕で砲撃を回避しましょう。'
  if (stage >= 21) return '敵巡洋艦の重砲に注意。煙幕で狙いを外し、一斉射撃で反撃しましょう。'
  return '第11海域から経路によって基本報酬が変わります。'
}

function SeaOrders({ progress, onChange }: Pick<Props, 'progress' | 'onChange'>) {
  const { stage, unlocked, bestScores } = progress
  const phase = phaseFor(stage)
  const { mission, firstClear } = victoryPoints(progress)
  const route = progress.approach ?? 'standard'
  const story = campaignStory[stage - 1]!
  const sortie = sortieStage(progress, stage)
  const { opening } = sortie
  const operation = opening ? openingBrief(opening) : operationBrief(stage)
  return <>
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
      <ChartPreview progress={progress} />
      <div className="sd-operation" aria-live="polite">
        <h3>{story.area}　{story.title}</h3>
        <p>{story.briefing}</p>
        {operation && <p><strong>作戦目標</strong>　{operation}</p>}
        <p><strong>敵艦隊</strong>　{enemyRoster(sortie).map(enemy =>
          <span key={enemy.label} style={{ display: 'inline-block' }}>{enemy.label}×{enemy.count}　</span>)}</p>
        <p><strong>特別功績</strong>　{masteryGoal(stage)}（勝利時 +{masteryValue(stage)}）</p>
        <p><strong>昇進スコア</strong>　任務達成・離脱 +{mission.toLocaleString('ja-JP')}点
          {firstClear > 0 && `　初突破 +${firstClear.toLocaleString('ja-JP')}点`}</p>
      </div>
      <p>第{phase.number}フェーズ　{phase.name}　／　最高スコア　{(bestScores[stage - 1] ?? 0).toLocaleString('ja-JP')}</p>
    </section>
    <section>
      <div className="sd-campaign-label">
        <label htmlFor="sd-approach">進入経路</label>
        <span>出撃位置・敵火力・基本報酬</span>
      </div>
      <select id="sd-approach" value={route} aria-describedby="sd-approach-info"
        onChange={event => onChange({ ...progress, approach: event.target.value as Approach })}>
        {Object.entries(approachLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <p id="sd-approach-info" aria-live="polite">
        {route === 'flank' ? '迂回して進入。'
          : route === 'direct' ? '正面から突入。'
            : '標準の経路で進入。'}
        敵艦火力 {Math.round(approachFirepower[route] * 100)}% ／ 勝利基本報酬 {Math.round(approachPayout(stage, route) * 100)}%
        <br />合流点の手前でも敵艦まで4kmで交戦開始。
        {approachAdvice(progress)}
      </p>
    </section>
    <DifficultyPicker progress={progress} onChange={onChange} />
  </>
}

function FleetOrders({ design, progress, onChange }: Pick<Props, 'design' | 'progress' | 'onChange'>) {
  const { equipped, escorts } = progress
  const { name, escortLimit, nextEscort } = rankAt(progress.totalScore)
  const [selected, select] = useState<number | null>(null)
  const count = escortCount(progress)
  const full = count >= escortLimit
  const occupied = selected !== null && !!escorts[selected]
  const atLimit = full && !occupied
  const target = selected ?? stations.findIndex((_, i) => !escorts[i])
  function assign(role: CampaignProgress['escorts'][number], moveTo?: number) {
    const next = [...escorts]
    if (moveTo !== undefined) next[moveTo] = escorts[target]!
    next[target] = role
    onChange({ ...progress, escorts: eligibleEscorts(progress, next) })
    select(null)
  }
  function choose(index: number) {
    if (occupied && selected !== index) assign(escorts[index] ?? null, index)
    else select(selected === index ? null : index)
  }
  const activeRelic = relics.find(relic => relic.id === equipped)
  const developed = developedEscorts(progress)
  return <>
    <section aria-labelledby="sd-escort-heading">
      <div className="sd-campaign-label">
        <h3 id="sd-escort-heading">僚艦</h3>
        <span aria-live="polite">自艦 1隻 ＋ 僚艦 {count} / {escortLimit}隻</span>
      </div>
      {progress.career?.difficulty === 'solo' && <p role="status">単艦挑戦中。編成を保存し、僚艦は出撃しません。</p>}
      <p>{name}の指揮上限は{escortLimit}隻。{nextEscort
        ? `あと${(nextEscort.score - progress.totalScore).toLocaleString('ja-JP')}点で${nextEscort.name}に昇進すると、${nextEscort.escortLimit}隻まで編成できます。`
        : '僚艦の全枠が解放されています。'}</p>
      <div className="sd-escort-grid sd-formation" role="group" aria-label="僚艦の配置">
        {formationGrid.map(position => {
          if (typeof position === 'string') return <span key={position} data-flagship={position === '自艦'}>{position}</span>
          const index = position - 1
          const role = stationRoles.find(option => option.id === escorts[index])
          return <button key={index} type="button" data-station={index} data-filled={!!role}
            disabled={atLimit && !role} aria-pressed={selected === index}
            onClick={() => choose(index)}>
            <b>{position}　{stations[index]!.label}</b>
            <small>{role ? role.label : occupied ? '移動先' : '空き'}</small>
          </button>
        })}
      </div>
      <div className="sd-formation-action">
        <span role="status">{selected === null
          ? full ? '配置した艦を選んで移動・交代・解除' : 'マスを選んで配置。艦だけ選ぶと空きマスに自動配置'
          : stations[selected]!.label + (occupied ? 'を選択中。別のマスで移動・交換、下の艦で交代' : 'に配置する艦を選択')}</span>
        {occupied && <button type="button" onClick={() => assign(null)}>外す</button>}
        {selected !== null && <button type="button" onClick={() => select(null)}>取消</button>}
      </div>
      {occupied && legacyEscorts.some(role => role.id === escorts[target]) &&
        <p role="status">選択中の艦は交代・解除すると再追加できません。</p>}
      {developed.length > 0 && <div className="sd-escort-grid sd-escort-options" role="group" aria-label="配置する僚艦">
        {developed.map(role => (
          <button key={role.id} type="button" data-escort={role.id} disabled={atLimit}
            aria-label={role.label + (occupied ? 'に交代' : 'を追加') + '　' + role.attack}
            onClick={() => assign(role.id)}>
            <b>{occupied ? '交代 ' : '＋ '}{role.label}</b><small>{role.attack}</small>
          </button>
        ))}
      </div>}
      <p>技術開発 → 改装・僚艦 → 僚艦　{developed.length} / {escortProjects.length} 開発済み</p>
      <div className="sd-campaign-label">
        <h3>護衛艦の購入</h3>
        <span aria-live="polite">資金 {progress.credits.toLocaleString('ja-JP')}</span>
      </div>
      <p>1隻ごとの買い切りです。外した艦は予備に戻り、無料で再配置できます。</p>
      <div className="sd-escort-grid sd-paid-escorts" role="group" aria-label="購入・再配置する護衛艦">
        {escortShop.map(({ id, label, attack, price }) => {
          const reserve = escortReserve(progress, id)
          const same = escorts[target] === id
          const short = !reserve && price > progress.credits
          return <button key={id} type="button" data-escort={id} disabled={atLimit || same || short}
            onClick={() => {
              onChange(assignPurchasedEscort(progress, id, target))
              select(null)
            }}>
            <b><ResearchIcon name={id} />{label}</b>
            <small>{attack}</small>
            <small>{same ? '配置中' : reserve ? `予備 ${reserve}隻・無料配置`
              : `購入 ${price.toLocaleString("ja-JP")}${short ? "（不足）" : ""}`}</small>
          </button>
        })}
      </div>
      <p>技術開発 → レア装備　{activeRelic ? activeRelic.name + 'を搭載中' : '未搭載'}</p>
    </section>
    <CareerPanel design={design} progress={progress} />
  </>
}
