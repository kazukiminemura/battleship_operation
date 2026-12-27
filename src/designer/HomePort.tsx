import type { ReactNode } from 'react'
import type { CampaignProgress } from '../game/campaign/progress'
import { gameLevels } from '../game/campaign/game-level'
import { difficultyOf } from '../game/campaign/career'
import { campaignStory } from '../game/data/campaign-story'
import { approachLabels } from '../game/ui/approach-labels'
import { stations, type Station } from './StationNav'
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

export function HomePort({ progress, ship, flagship, guide, recommended, speed, ready, saves, onSelect, onDeploy, onTitle }: Props) {
  const mission = campaignStory[progress.stage - 1]!
  const difficulty = difficultyOf(progress)
  const nightRoute = difficulty === 'night' && progress.stage === 1
  const difficultyLabel = { normal: '', night: '周回夜戦', elite: '精鋭', solo: '単艦挑戦' }[difficulty]
  return <main className="home-port">
    <header>
      <h1>母港 <small>HOME PORT</small></h1>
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
          {key === 'fleet' && <small>{progress.escorts.length}/3</small>}
        </button>)}
    </nav>
    <footer>
      <div><small>旗艦</small><strong>{ship}</strong><span>{speed.toFixed(1)} kt</span></div>
      <div><small>第{progress.stage}海域　{mission.area}</small><strong>{nightRoute ? '双礁水道' : mission.title}</strong>
        <span>敵レベル {gameLevels[progress.gameLevel ?? 'normal'].label}　進入 {approachLabels[progress.approach ?? 'standard']}　{difficultyLabel}</span>
      </div>
      {onDeploy && <button type="button" onClick={onDeploy}>{ready ? '出撃' : '設計を修正'}</button>}
    </footer>
  </main>
}
