import { bridgeMark } from '../game/data/equipment-series'
import { ComparisonStats } from './ComparisonStats'
import { WeaponPreview } from './WeaponPreview'
import { BridgeElevation } from './naval-part-drawings'
import { PartPlanDrawing } from './PartDrawing'
import { systemEffect } from '../game/data/system-ratings'
import { useResearchScroll } from './research-navigation'
import { useState } from 'react'
import { developEquipment, frontBridge, hasLevel } from '../game/campaign/equipment'
import type { CampaignProgress } from '../game/campaign/progress'
import type { PlayerShipType } from '../game/data/masterdata'
import { countries } from './national-comparison'
import type { equipmentTrees } from './equipment-catalog'
import { HLG_PART_BY_ID } from './hlg-system'
import './NationalResearch.css'
import './BridgeResearch.css'

type Reward = typeof equipmentTrees[number]['nodes'][number]['rewards'][number]
interface Props {
  reward: Reward
  type: PlayerShipType
  progress: CampaignProgress
  onChange: (next: CampaignProgress) => void
}

const nations = ['jp', 'us', 'uk', 'de']
const marks = [...'1234567αβγδ']

export function BridgeResearch({ reward, type, progress, onChange }: Props) {
  const comparison = useResearchScroll(reward.id + type)
  const [message, setMessage] = useState('')
  const ids = progress.equipment
  const levels = reward.levels.filter(l => l.parts[0]!.allowedShipClasses.includes(type))
  const columns = nations.map(code => levels.filter(l => l.parts[0]!.seriesId!.endsWith('.' + code)))
  const front = reward.id === frontBridge
  return <section className="sd-bridge-research sd-bridge-models" aria-label={reward.name + 'の国別開発'}>
    <div className="sd-system-guide">
      <strong>出撃には艦橋が必要</strong>　開発後に搭載すると、各能力が上限100まで加算されます。
      <div>指揮能力100で{systemEffect('command')}。対空管制100で{systemEffect('aaControl')}。</div>
      <div>{front ? '前艦橋Iで同じ艦種・国の後艦橋Iと電波照準儀・発砲遅延装置を解放。'
        : '同じ艦種・国の前艦橋Iから開発。後艦橋Iで「応急・防御」を解放。'}</div>
    </div>
    <div className="sd-bridge-legend">
      <span>★ 同じ行で最軽量　搭載後の合計は「手動設計 → 性能」で確認</span>
      <span role="status">{message}</span>
    </div>
    <div ref={comparison} className="sd-country-scroll" role="region" aria-label="艦橋性能比較" tabIndex={0}>
      <div className="sd-country-grid">
        {countries.map((country, i) => <h4 key={country}>{country}　{columns[i]!.filter(l => hasLevel(ids, l.id)).length}/{columns[i]!.length}</h4>)}
        {marks.map(mark => {
          const row = columns.map(column => column.find(l => l.mark === mark))
          const parts = row.flatMap(l => l?.parts ?? [])
          if (!parts.length) return null
          return row.map((level, index) => {
            if (!level) return <div key={mark + index} className="sd-hull-gap">{bridgeMark(mark)}　該当なし</div>
            const part = level.parts[0]!
            const owned = hasLevel(ids, level.id)
            const prerequisite = !owned && level.requires && !hasLevel(ids, level.requires)
              ? HLG_PART_BY_ID[level.requires]!.name : null
            const shortage = level.cost - progress.credits
            return <div key={level.id} tabIndex={-1} data-candidate={!owned && !prerequisite} className="sd-national-row" data-owned={owned}
              data-connected={mark !== '1'}>
              <strong>{reward.name}{bridgeMark(mark)}
                <span className="sd-bridge-shape" aria-hidden="true">
                  <svg viewBox="0 0 100 100"><BridgeElevation part={part} /></svg>
                  <PartPlanDrawing part={part} symbol />
                </span>
              </strong>
              <button type="button" data-develop={level.id} disabled={owned || !!prerequisite || shortage > 0}
                aria-label={part.name + (owned ? ' 開発済' : 'を開発　' + level.cost)}
                onClick={() => {
                  const updated = developEquipment(progress, level.id)
                  if (updated === progress) return
                  onChange(updated)
                  setMessage(part.name + 'を開発しました。')
                }}>{owned ? '✓ 開発済' : '開発 ' + level.cost}</button>
              <WeaponPreview part={part} />
              <ComparisonStats part={part} peers={parts} />
              {!owned && (prerequisite || shortage > 0) && <small>{prerequisite
                ? '先に' + prerequisite : '資金があと ' + shortage + ' 必要'}</small>}
            </div>
          })
        })}
      </div>
    </div>
  </section>
}
