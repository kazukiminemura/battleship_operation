import { useState } from 'react'
import type { CampaignProgress } from '../game/campaign/progress'
import { portGuideKey } from '../game/storage/save-keys'
import { portActionLabel, stations, type Destination, type Station } from './StationNav'
import './PortGuide.css'

function readVisits(progress: CampaignProgress): Station[] | null {
  try {
    const saved = localStorage.getItem(portGuideKey)
    if (saved === 'done') return null
    if (saved !== null) {
      const visited = saved.split(',')
      return stations.map(([id]) => id).filter(id => visited.includes(id))
    }
  } catch { /* Storage is optional. */ }
  return progress.unlocked > 1 || progress.laps || progress.career?.records.length ? null : []
}

export function usePortGuide(progress: CampaignProgress) {
  const [visits, setVisits] = useState(() => readVisits(progress))
  function save(next: Station[] | null) {
    setVisits(next)
    try {
      localStorage.setItem(portGuideKey, !next || next.length === stations.length ? 'done' : next.join(','))
    } catch { /* Keep guiding for this visit. */ }
  }
  return {
    visits,
    next: visits ? stations.find(([id]) => !visits.includes(id)) : undefined,
    enter(destination: Destination) {
      if (visits && destination !== 'port' && !visits.includes(destination)) save([...visits, destination])
    },
    finish: () => save(null),
    replay: () => save([]),
  }
}

interface Props {
  guide: ReturnType<typeof usePortGuide>
  step: Destination
  visit: (destination: Destination) => void
  ready: boolean
  progress: CampaignProgress
}

export function PortGuide({ guide, step, visit, ready, progress }: Props) {
  const { visits, next } = guide
  if (!visits) return step === 'port'
    ? <button type="button" className="sd-guide-replay" onClick={guide.replay}>母港ガイド</button>
    : null
  const complete = !next && step === 'port'
  const action = portActionLabel(ready)
  const tips = {
    port: next
      ? (visits.length ? '残りの施設を見てみましょう。' : 'まずは旗艦の装備を確認。') + (ready ? 'すぐに出撃もできます。' : '')
      : ready ? `準備完了！「${action}」で作戦説明へ進みましょう。` : `「${action}」で出撃前の警告を確認しましょう。`,
    design: ready ? '「おまかせ」で一括配置、個別の調整は「手動設計」で行えます。'
      : '「かんたん設計」で警告を確認し、装備を見直しましょう。',
    fleet: progress.career?.difficulty === 'solo' ? '単艦挑戦では僚艦は母港に待機します。'
      : progress.escorts.some(Boolean) ? '配置済みの僚艦を選び、移動先や交代する艦を選べます。'
      : 'マスを選んで「護衛」を押すと、そこに僚艦を配置できます。単艦でも出撃できます。',
    tech: '「基礎研究」で強化費用を確認しましょう。資金は戦闘で獲得できます。',
    sea: '海図で進入経路を確認しましょう。迷ったら「迂回（易）」を選べます。',
  }
  return <aside className="sd-guide" data-step={step} aria-label="母港ガイド">
    <b>母港ガイド　{visits.length}/{stations.length}</b>
    <span aria-live="polite">{tips[step]}</span>
    {!complete && <button type="button" className="sd-guide-next" onClick={() => visit(next?.[0] ?? 'port')}>
      {next ? next[1] + 'へ' : '母港に戻る'} →
    </button>}
    <button type="button" onClick={guide.finish}>{complete ? '閉じる' : 'スキップ'}</button>
  </aside>
}
