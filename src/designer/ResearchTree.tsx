import { ResearchIcon, type IconName } from './ResearchIcon'
import { FleetResearch } from './FleetResearch'
import { ShipResearch } from './ShipResearch'
import { EquipmentTree } from './EquipmentTree'
import type { PlayerShipType } from '../game/data/masterdata'
import { useState } from 'react'
import {
  invest, investSpecialty, MAX_LEVEL, researchCost, researchTracks,
  specialties, specialtyCost, specialtyLevel, type CampaignProgress, type Research,
} from '../game/campaign/progress'
import { HLG_PART_BY_ID } from './hlg-system'
import './ResearchTree.css'

interface Props {
  shipType: PlayerShipType
  progress: CampaignProgress
  onChange: (next: CampaignProgress) => void
}

function price(amount: number) {
  return amount.toLocaleString('ja-JP')
}

const baseIcons = { guns: 'target', hull: 'armor', reload: 'reload' } as const
const specialtyIcons: Record<string, IconName> = {
  'main-shell': 'shell', 'secondary-shell': 'double', bulkheads: 'walls',
  'aa-shell': 'defense', 'torpedo-loader': 'torpedo', 'missile-loader': 'missile',
}

function TechNode({ icon, name, effect, cost, credits, done, requires, onBuy, research, specialty }: {
  icon: IconName
  name: string
  effect: string
  cost: number
  credits: number
  done: boolean
  requires?: number
  onBuy: () => void
  research?: Research
  specialty?: string
}) {
  const ready = !done && !requires && credits >= cost
  return <button type="button" className="sd-tech-node" data-done={done}
    data-research={research} data-specialty={specialty} disabled={!ready} onClick={onBuy}>
    <b><ResearchIcon name={icon} />{name}</b>
    <span>{effect}</span>
    <small>{done ? '✓ 開発済' : requires ? `Lv.${requires} が必要`
      : ready ? '開発 ' + price(cost) : 'あと ' + price(cost - credits)}</small>
  </button>
}

export function ResearchTree({ progress, onChange, shipType }: Props) {
  const [mode, setMode] = useState<'equipment' | 'ships' | 'base' | 'fleet'>('equipment')
  const [id, setId] = useState<Research>('guns')
  const track = researchTracks.find(t => t.id === id)!
  const level = progress.levels[id]
  const branches = specialties.filter(s => s.track === id)
  const weapon = HLG_PART_BY_ID[track.partId]!.name
  const base = (target: number) => <TechNode key={target} icon={baseIcons[id]}
    name={`Lv.${target}　+${target * 10}%`}
    effect={target === 2 ? weapon + ' 解禁' : track.detail}
    cost={researchCost(target - 1)} credits={progress.credits} done={target <= level}
    requires={level < target - 1 ? target - 1 : undefined}
    research={target === Math.min(level + 1, MAX_LEVEL) ? id : undefined}
    onBuy={() => onChange(invest(progress, id))} />
  const branch = (item: typeof specialties[number]) => <TechNode icon={specialtyIcons[item.id] ?? baseIcons[id]} name={item.name} effect={item.detail}
    specialty={item.id} cost={specialtyCost} credits={progress.credits}
    done={progress.specialties.includes(item.id)} requires={level < specialtyLevel ? specialtyLevel : undefined}
    onBuy={() => onChange(investSpecialty(progress, item.id))} />

  return <section className="sd-tech" aria-label="研究分野">
    <div className="sd-tech-mode">
      <button type="button" aria-pressed={mode === 'equipment'} onClick={() => setMode('equipment')}><ResearchIcon name="equipment" />装備開発</button>
      <button type="button" aria-pressed={mode === 'ships'} onClick={() => setMode('ships')}><ResearchIcon name="ships" />艦種開発</button>
      <button type="button" aria-pressed={mode === 'base'} onClick={() => setMode('base')}><ResearchIcon name="base" />基礎研究</button>
      <button type="button" aria-pressed={mode === 'fleet'} onClick={() => setMode('fleet')}><ResearchIcon name="cruiser" />艦隊研究</button>
    </div>
    {mode === 'fleet' ? <FleetResearch progress={progress} onChange={onChange} />
      : mode === 'ships' ? <ShipResearch progress={progress} onChange={onChange} />
      : mode === 'equipment' ? <EquipmentTree progress={progress} shipType={shipType} onChange={onChange} /> : <>
    <div className="sd-tech-types">
      {researchTracks.map(t => <button type="button" key={t.id} aria-pressed={t.id === id}
        onClick={() => setId(t.id)}><ResearchIcon name={baseIcons[t.id]} />{t.name} Lv.{progress.levels[t.id]}</button>)}
    </div>
    <p aria-live="polite">{track.detail} +{level * 10}%（基礎）　専門 {branches.filter(b => progress.specialties.includes(b.id)).length}/2</p>
    <div className="sd-tech-path">
      {base(1)}
      {base(2)}
    </div>
    <div className="sd-tech-fork">
      {branch(branches[0]!)}
      <div className="sd-tech-path">
        {Array.from({ length: MAX_LEVEL - 2 }, (_, i) => base(i + 3))}
      </div>
      {branch(branches[1]!)}
    </div>
    <p>中央は基礎強化。左右の専門技術は両方取得できます。</p>
    {level >= 2 && <p>「{weapon}」は手動設計の「全部品」で「研究開発」と検索。</p>}
    </>}
  </section>
}
