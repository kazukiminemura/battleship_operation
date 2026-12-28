import { rankPatchUrl } from '../game/ui/rank-patch'
import { useRef, type ReactNode } from 'react'
import { rankAt, ranks } from '../game/campaign/rank'
import { escortCount, type CampaignProgress } from '../game/campaign/progress'
import { gameLevels } from '../game/campaign/game-level'
import { difficultyOf } from '../game/campaign/career'
import { campaignStory } from '../game/data/campaign-story'
import { approachLabels } from '../game/ui/approach-labels'
import { portActionLabel, stations, type Station } from './StationNav'
import './HomePort.css'

interface Props {
  progress: CampaignProgress
  ship: string
  flagship: ReactNode
  guide: ReactNode
  recommended?: Station
  speed: number
  ready: boolean
  saves: ReactNode
  onSelect: (station: Station) => void
  onDeploy?: () => void
  onTitle?: () => void
}

function OfficerRank({ rank }: { rank: ReturnType<typeof rankAt> }) {
  const dialog = useRef<HTMLDialogElement>(null)
  return <>
    <button type="button" className="port-rank" aria-haspopup="dialog" onClick={() => {
      dialog.current?.showModal()
      dialog.current?.querySelector('tr[aria-current=true]')?.scrollIntoView({ block: 'center' })
    }}>
      <img className="rank-patch" src={rankPatchUrl(rank.index)} alt="" width="48" height="48" />
      <span><strong>{rank.name}</strong> 累計 {rank.total.toLocaleString('ja-JP')} 点　指揮 +{rank.commandBonus}</span>
      <progress max="1" value={rank.fraction} aria-label="昇進までの進捗" />
      <small>{rank.next ? `${rank.next}まであと ${rank.remaining.toLocaleString('ja-JP')} 点` : '最高階級'}　勝利手当 +{rank.rate}%</small>
    </button>
    <dialog className="sd-saves rank-table" ref={dialog} aria-label="階級と昇進特典" onKeyDown={e => e.stopPropagation()}>
      <h2>階級と昇進特典</h2>
      <p>勝敗を問わず戦果画面でスコアが加算されます。昇進祝い金は各階級で一度、勝利手当は次の出撃から勝利するたびに受け取れます。</p>
      <p>昇進ごとに指揮値が4上がり、装填後の自動射撃待ちが短くなります。装備との合計は最大100です。</p>
      <div className="rank-scroll"><table>
        <thead><tr><th>階級</th><th>必要累計点</th><th>祝い金</th><th>手当</th><th>指揮</th><th>僚艦</th></tr></thead>
        <tbody>{ranks.map(step => <tr key={step.name} aria-current={rank.name === step.name}>
          <th><img src={rankPatchUrl(step.index)} alt="" width="32" height="32" />{step.name}</th><td>{step.score.toLocaleString('ja-JP')}</td>
          <td>{step.grant.toLocaleString('ja-JP')}</td><td>+{step.rate}%</td>
          <td>+{step.commandBonus}</td><td>{step.escortLimit}隻</td>
        </tr>)}</tbody>
      </table></div>
      <button type="button" onClick={() => dialog.current?.close()}>閉じる</button>
    </dialog>
  </>
}

export function HomePort({ progress, ship, flagship, guide, recommended, speed, ready, saves, onSelect, onDeploy, onTitle }: Props) {
  const rank = rankAt(progress.totalScore)
  const mission = campaignStory[progress.stage - 1]!
  const difficulty = difficultyOf(progress)
  const nightRoute = difficulty === 'night' && progress.stage === 1
  const difficultyLabel = { normal: '', night: '周回夜戦', elite: '精鋭', solo: '単艦挑戦' }[difficulty]
  return <main className="home-port">
    <header>
      <h1>
        <svg viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="16" cy="6" r="3" />
          <path d="M16 9v20 M9 13h14 M3 18q2 9 13 11 11-2 13-11 M3 23v-5l5 2 M29 23v-5l-5 2" />
        </svg>
        母港 <small>HOME PORT</small>
      </h1>
      <OfficerRank rank={rank} />
      <span>資金 <b>{progress.credits.toLocaleString('ja-JP')}</b></span>
      {saves}
      {onTitle && <button type="button" onClick={onTitle}>タイトルへ</button>}
    </header>
    {flagship}
    {guide}
    <nav aria-label="母港施設">
      {stations.map(([key, title, icon]) =>
        <button key={key} data-panel={key} data-recommended={recommended === key} type="button" aria-label={title} onClick={() => onSelect(key)}>
          <svg viewBox="0 0 32 32" aria-hidden="true" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" fill="none"><path d={icon} /></svg>
          <span>{title}</span>
          {key === 'fleet' && <small>{escortCount(progress)}/{rank.escortLimit}</small>}
        </button>)}
    </nav>
    <footer>
      <div><small>旗艦</small><strong>{ship}</strong><span>{speed.toFixed(1)} kt</span></div>
      <div><small>第{progress.stage}海域　{mission.area}</small><strong>{nightRoute ? '双礁水道' : mission.title}</strong>
        <span>敵レベル {gameLevels[progress.gameLevel ?? 'normal'].label}　進入 {approachLabels[progress.approach ?? 'standard']}　{difficultyLabel}</span>
      </div>
      {onDeploy && <button type="button" onClick={onDeploy}>{portActionLabel(ready)}</button>}
    </footer>
  </main>
}
