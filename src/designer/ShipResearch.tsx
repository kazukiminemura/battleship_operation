import { useState } from 'react'
import { NationalResearch } from './NationalResearch'
import { ResearchIcon } from './ResearchIcon'
import type { CampaignProgress } from '../game/campaign/progress'
import { developHull, hullCosts, hullSeries } from '../game/campaign/hull-research'
import { designHullSize } from '../game/data/hull-size'
import { modelDimensions } from '../game/data/ship-dimensions'
import { developShip, hasShip, shipProjects } from '../game/campaign/ship-research'
import type { PlayerShipType } from '../game/data/masterdata'
import './ShipResearch.css'

interface Props {
  progress: CampaignProgress
  onChange: (next: CampaignProgress) => void
}

export function ShipPurchase({ type, progress, onChange }: Props & { type: PlayerShipType }) {
  const { requires, name, cost } = shipProjects[type]
  if (!requires || hasShip(progress, type)) return null
  const short = cost - progress.credits
  const ready = progress.shipClass === requires
  return <button className="sd-buy-ship" type="button" disabled={!ready || short > 0}
    onClick={() => onChange(developShip(progress, type))}>
    <ResearchIcon name={type} />{name}を開発　{cost.toLocaleString('ja-JP')}
    {!ready ? <small>先に{shipProjects[requires].name}を開発</small>
      : short > 0 && <small>あと {short.toLocaleString('ja-JP')}</small>}
  </button>
}

function HullBranch({ type, progress, onChange }: Props & { type: PlayerShipType }) {
  const level = progress.hullLevels[type]
  return <div className="sd-hull-branch">
    <strong><ResearchIcon name={type} />{shipProjects[type].name} ✓　使用可能</strong>
    {hullSeries(type).map((hull, index) => {
      const { l, w } = modelDimensions(hull.templateId, type)
      const { maxWeight } = designHullSize(hull.templateId)
      const cost = hullCosts[type][index - 1] ?? 0
      const short = cost - progress.credits
      const owned = level > index
      return <div className="sd-hull-level" key={hull.templateId}>
        <span><ResearchIcon name={type} />{hull.name}<small>{l} × {w} m　{maxWeight.toLocaleString('ja-JP')} t</small></span>
        {owned ? <b>開発済</b> : <button type="button" aria-label={hull.name + 'を開発　' + cost}
          data-hull-project={hull.templateId} disabled={index !== level || short > 0}
          onClick={() => onChange(developHull(progress, type, index + 1))}>
          開発 {cost.toLocaleString('ja-JP')}
          {index !== level ? <small>先にII型を開発</small> : short > 0 && <small>あと {short.toLocaleString('ja-JP')}</small>}
        </button>}
      </div>
    })}
  </div>
}

export function ShipResearch({ progress, onChange }: Props) {
  const [national, setNational] = useState(false)
  return <>
    <div className="sd-ship-modes" role="group" aria-label="船体開発の種類">
      <button type="button" aria-pressed={!national} onClick={() => setNational(false)}>
        <ResearchIcon name="ships" />艦種・大型化
      </button>
      <button type="button" aria-pressed={national} onClick={() => setNational(true)}>
        <ResearchIcon name="cruiser" />各国船体
      </button>
    </div>
    {national ? <NationalResearch progress={progress} onChange={onChange} /> : <StandardResearch progress={progress} onChange={onChange} />}
  </>
}

function StandardResearch({ progress, onChange }: Props) {
  return <>
    <p>全長 × 全幅と重量上限を比較し、船体を開発できます。</p>
    <div className="sd-tech-path sd-ship-path">
      {(['destroyer', 'cruiser', 'battleship'] as const).map(type =>
        hasShip(progress, type)
          ? <HullBranch key={type} type={type} progress={progress} onChange={onChange} />
          : <ShipPurchase key={type} type={type} progress={progress} onChange={onChange} />)}
    </div>
    <p>開発した艦は設計図の上の「艦船選択」で選べます。</p>
  </>
}
