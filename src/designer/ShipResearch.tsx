import { researchChoice } from './research-navigation'
import { useState } from 'react'
import { NationalResearch } from './NationalResearch'
import { ResearchIcon } from './ResearchIcon'
import type { CampaignProgress } from '../game/campaign/progress'
import { NATIONAL_HULLS } from '../game/data/hull-catalog'
import { currentShipProject, developShip, hasShip, shipProjectForFamily, shipProjectOrder, shipProjects, type ShipProject } from '../game/campaign/ship-research'
import './ShipResearch.css'

interface Props {
  progress: CampaignProgress
  onChange: (next: CampaignProgress) => void
}

function ShipPurchase({ type, progress, onChange }: Props & { type: ShipProject }) {
  const { requires, name, cost } = shipProjects[type]
  if (!requires) return null
  const short = cost - progress.credits
  const ready = currentShipProject(progress) === requires
  return <button className="sd-buy-ship" type="button" disabled={!ready || short > 0}
    onClick={() => onChange(developShip(progress, type))}>
    <ResearchIcon name={type} />{name}を開発　{cost.toLocaleString('ja-JP')}
    {!ready ? <small>先に{shipProjects[requires].name}を開発</small>
      : short > 0 && <small>あと {short.toLocaleString('ja-JP')}</small>}
  </button>
}

const useFamily = researchChoice<string>()

export function ShipResearch({ progress, onChange }: Props) {
  const [family, setFamily] = useFamily(shipProjects[currentShipProject(progress)].name)
  const [query, setQuery] = useState('')
  const selected = family ? shipProjectForFamily(family) : undefined
  const owned = new Set(progress.nationalHulls)
  function choose(value: string) {
    setFamily(value)
    setQuery('')
  }
  return <div className="sd-ship-tree">
    <div className="sd-ship-path" role="group" aria-label="艦種の開発順">
      <h3>艦種開発</h3>
      {shipProjectOrder.map(type => {
        const unlocked = hasShip(progress, type)
        const hulls = NATIONAL_HULLS.filter(h => shipProjectForFamily(h.national.family) === type)
        const count = hulls.filter(h => owned.has(h.templateId)).length
        return <div key={type} className="sd-ship-step">
          <button type="button" data-ship-branch={type} aria-pressed={selected === type}
            onClick={() => choose(shipProjects[type].name)}>
            <span><ResearchIcon name={type} />{shipProjects[type].name}</span>
            <small>{unlocked ? '原型 開発済　各国 ' + count + '/' + hulls.length : '未解放・船体を見る'}</small>
          </button>
          {!unlocked && <ShipPurchase type={type} progress={progress} onChange={next => {
            choose(shipProjects[type].name)
            onChange(next)
          }} />}
        </div>
      })}
    </div>
    <NationalResearch family={family} onFamily={choose} query={query} onQuery={setQuery}
      types={selected ? [selected] : shipProjectOrder} progress={progress} onChange={onChange} />
  </div>
}
